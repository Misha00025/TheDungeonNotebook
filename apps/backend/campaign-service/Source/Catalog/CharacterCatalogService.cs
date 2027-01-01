using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Operations;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using System.Text.Json;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Characters;

namespace Tdn.Campaigns.Catalog;

public sealed class CharacterCatalogService<TCatalog>(
    ICharacterAccess characters,
    CatalogService<TCatalog> catalog,
    ICatalogStore<TCatalog> catalogStore,
    ICharacterCatalogStore<TCatalog> store,
    IContentStore content,
    RedisOperationExecutor? operations = null) where TCatalog : ICatalogType
{
    private static string LocalCollection => TCatalog.CharacterContentsCollection;
    private static string DefinitionCollection => TCatalog.ContentsCollection;
    private static string CatalogKind => TCatalog.HasQuantity ? "items" : "skills";

    public async Task<IReadOnlyList<CharacterCatalogEntryEnvelope>> ListAsync(Subject? subject, int campaignId, Guid characterId, CancellationToken ct)
    {
        await characters.RequireAsync(subject, campaignId, characterId, false, ct);
        var entries = await store.ListAsync(campaignId, characterId, ct);
        var result = new List<CharacterCatalogEntryEnvelope>();
        foreach (var entry in entries)
        {
            var definition = await catalogStore.GetAsync(campaignId, entry.CatalogEntryId, ct) ?? throw NotFound(entry.Id);
            result.Add(await BuildEnvelope(entry, definition, ct));
        }
        return result;
    }
    public async Task<CharacterCatalogEntryEnvelope> GetAsync(Subject? subject, int campaignId, Guid characterId, Guid entryId, CancellationToken ct)
    {
        await characters.RequireAsync(subject, campaignId, characterId, false, ct);
        var entry = await RequireRecord(campaignId, characterId, entryId, ct);
        var definition = await catalogStore.GetAsync(campaignId, entry.CatalogEntryId, ct) ?? throw NotFound(entryId);
        return await BuildEnvelope(entry, definition, ct);
    }
    public async Task<(CharacterCatalogAddResponse Result, bool Created)> AddAsync(Subject? subject, int campaignId, Guid characterId, CharacterCatalogAddRequest request, CancellationToken ct)
    {
        await characters.RequireAsync(subject, campaignId, characterId, true, ct);
        var requestId = RequireRequestId(request.RequestId);
        var definitionId = request.CatalogEntryId is { } id && id != Guid.Empty ? id : throw BadRequest("invalid_catalog_entry_id", "A non-empty catalogEntryId is required.");
        if (request.Attributes is null) throw BadRequest("invalid_attributes", "attributes is required.");
        await catalog.GetVisibleEntryForCharacterAddAsync(subject, campaignId, definitionId, ct);
        var operationExecutor = operations ?? throw new InvalidOperationException("The Redis operation executor is required for character catalog additions.");
        var result = await operationExecutor.ExecuteAsync(
            OperationScope(characterId),
            campaignId,
            subject!,
            requestId,
            FingerprintAdd(definitionId, request),
            async (serverEntryId, ensureLeaseAsync, token) =>
            {
                var resourceEntryId = serverEntryId;
                var publicationStarted = false;
                async Task EnsureLeaseAsync(Guid entryId)
                {
                    resourceEntryId = entryId;
                    await EnsureLeaseForPublicationAsync(ensureLeaseAsync, token, entryId, definitionId, requestId);
                    publicationStarted = true;
                }
                try
                {
                    return await store.WithCharacterLockAsync(campaignId, definitionId, characterId, async () =>
                    {
                        await characters.RequireAsync(subject, campaignId, characterId, true, token);
                        var definition = await catalog.GetVisibleEntryForCharacterAddAsync(subject, campaignId, definitionId, token);
                        var schema = await catalog.GetSchemaForCharacterAsync(campaignId, token);
                        var source = await catalog.GetDefinitionContentForCharacterAsync(campaignId, definitionId, token);
                        var sourceValues = CatalogAttributeValues.FilterReadable(source.Data.Attributes, schema.Data);
                        var values = ValidateLocalAttributes(request.Attributes!, schema.Data, null, sourceValues);
                        var quantity = ValidateQuantity(definition, request.Quantity, true);
                        var stackable = IsStackable(definition);
                        if (stackable && values.Length > 0) throw BadRequest("stack_state_not_supported", "Stackable items cannot have character attributes.");

                        if (stackable)
                        {
                            var existing = (await store.ListAsync(campaignId, characterId, token)).SingleOrDefault(x => x.CatalogEntryId == definitionId);
                            if (existing is not null)
                            {
                                var combined = CombineQuantity(definition, existing.Quantity!.Value, quantity!.Value);
                                await EnsureLeaseAsync(existing.Id);
                                if (!await store.UpdateQuantityAsync(campaignId, characterId, existing.Id, combined, existing.MetadataRevision, token))
                                    throw Conflict(existing.Id, "revision_conflict");
                                existing.Quantity = combined;
                                existing.MetadataRevision++;
                                return new CharacterCatalogOperationResult(
                                    new CharacterCatalogAddResponse(requestId, await BuildEnvelope(existing, definition, token)),
                                    false);
                            }
                        }

                        var record = new CharacterCatalogEntry<TCatalog>
                        {
                            Id = serverEntryId,
                            CampaignId = campaignId,
                            CharacterId = characterId,
                            CatalogEntryId = definitionId,
                            Quantity = quantity
                        };
                        if (await store.GetAsync(campaignId, characterId, serverEntryId, token) is not null)
                            throw AlreadyPublished(serverEntryId, requestId);
                        if (!stackable)
                        {
                            if (await content.GetAsync<CharacterCatalogContent>(LocalCollection, campaignId, serverEntryId, token) is not null)
                                throw ContentAlreadyPrepared(serverEntryId, requestId);
                            await EnsureLeaseAsync(serverEntryId);
                            await CreateLocalContent(campaignId, record.Id, values, token);
                        }
                        await EnsureLeaseAsync(serverEntryId);
                        var created = await store.CreateAsync(record, token);
                        return new CharacterCatalogOperationResult(
                            new CharacterCatalogAddResponse(requestId, await BuildEnvelope(created, definition, token)),
                            true);
                    }, token);
                }
                catch (Exception exception) when (publicationStarted && IsSqlWriteFailure(exception))
                {
                    throw PublicationOutcomeUnknown(resourceEntryId, definitionId, requestId);
                }
            },
            ct);
        return (result.Result, result.Created);
    }

    public async Task<CharacterCatalogAddResponse> CreateOwnAsync(Subject? subject, int campaignId, Guid characterId, CharacterCatalogCreateRequest request, CancellationToken ct)
    {
        await characters.RequireAsync(subject, campaignId, characterId, true, ct);
        var requestId = RequireRequestId(request.RequestId);
        if (request.Definition is null || request.Attributes is null) throw BadRequest("invalid_definition", "definition and attributes are required.");
        var input = request.Definition;
        await catalog.RequireCharacterOwnedCreationAccessAsync(subject, campaignId, input.IsHidden, ct);
        catalog.ValidateSkillActivationStructure(input.SkillActivation);
        var create = new CatalogCreateRequest { RequestId = requestId, Name = input.Name, IsHidden = input.IsHidden, QuantityUnit = input.QuantityUnit, AllowNegative = input.AllowNegative, Description = input.Description, Attributes = input.Attributes, SkillActivation = input.SkillActivation };
        var definitionId = Guid.NewGuid();
        var operationExecutor = operations ?? throw new InvalidOperationException("The Redis operation executor is required for character catalog additions.");
        var result = await operationExecutor.ExecuteAsync(
            OperationScope(characterId),
            campaignId,
            subject!,
            requestId,
            FingerprintCreateOwn(request),
            async (serverEntryId, ensureLeaseAsync, token) =>
            {
                var publicationStarted = false;
                async Task EnsureLeaseAsync()
                {
                    await EnsureLeaseForPublicationAsync(ensureLeaseAsync, token, serverEntryId, definitionId, requestId);
                    publicationStarted = true;
                }
                try
                {
                    var formulaIds = typeof(TCatalog) == typeof(SkillCatalog)
                        ? (input.SkillActivation?.Modifiers ?? []).Select(x => x.FormulaId).Distinct().ToArray()
                        : [];
                    return await store.WithNewDefinitionCharacterLockAsync(campaignId, characterId, async () =>
                    {
                        await characters.RequireAsync(subject, campaignId, characterId, true, token);
                        var prepared = await catalog.PrepareCharacterOwnedEntryAsync(subject, campaignId, create, definitionId, token);
                        var quantity = ValidateQuantity(prepared.Entry, request.Quantity, true);
                        var schema = prepared.Schema.Data;
                        var source = CatalogAttributeValues.FilterReadable(prepared.Content.Attributes, schema);
                        var values = ValidateLocalAttributes(request.Attributes!, schema, null, source);
                        var stackable = IsStackable(prepared.Entry);
                        if (stackable && values.Length > 0)
                            throw BadRequest("stack_state_not_supported", "Stackable items cannot have character attributes.");
                        if (await store.GetAsync(campaignId, characterId, serverEntryId, token) is not null)
                            throw AlreadyPublished(serverEntryId, requestId);
                        if (await content.GetAsync<CatalogContent>(DefinitionCollection, campaignId, definitionId, token) is not null)
                            throw ContentAlreadyPrepared(definitionId, requestId);
                        if (!stackable && await content.GetAsync<CharacterCatalogContent>(LocalCollection, campaignId, serverEntryId, token) is not null)
                            throw ContentAlreadyPrepared(serverEntryId, requestId);
                        if (typeof(TCatalog) == typeof(SkillCatalog))
                        {
                            if (formulaIds.Length > 0) await store.LockFormulasAsync(campaignId, formulaIds, token);
                            await catalog.ValidateSkillActivationAsync(campaignId, prepared.Content.SkillActivation, token);
                        }
                        await EnsureLeaseAsync();
                        await content.CreateAsync(DefinitionCollection, campaignId, definitionId, prepared.Content, token);
                        var record = new CharacterCatalogEntry<TCatalog>
                        {
                            Id = serverEntryId,
                            CampaignId = campaignId,
                            CharacterId = characterId,
                            CatalogEntryId = definitionId,
                            Quantity = quantity
                        };
                        if (!stackable)
                        {
                            await EnsureLeaseAsync();
                            await CreateLocalContent(campaignId, record.Id, values, token);
                        }
                        await EnsureLeaseAsync();
                        var published = await catalogStore.CreateAsync(prepared.Entry, token);
                        await EnsureLeaseAsync();
                        var createdRecord = await store.CreateAsync(record, token);
                        return new CharacterCatalogOperationResult(
                            new CharacterCatalogAddResponse(requestId, await BuildEnvelope(createdRecord, published, token)),
                            true);
                    }, token);
                }
                catch (Exception exception) when (publicationStarted && IsSqlWriteFailure(exception))
                {
                    throw PublicationOutcomeUnknown(serverEntryId, definitionId, requestId);
                }
            },
            ct);
        return result.Result;
    }

    public async Task<CharacterCatalogEntryEnvelope> UpdateQuantityAsync(Subject? subject, int campaignId, Guid characterId, Guid entryId, CharacterCatalogQuantityUpdateRequest request, CancellationToken ct)
    {
        await characters.RequireAsync(subject, campaignId, characterId, true, ct);
        if (!TCatalog.HasQuantity) throw BadRequest("invalid_quantity", "Skills do not have a quantity.");
        if (request.ExpectedRevision is not > 0 || request.Quantity is null) throw BadRequest("invalid_quantity", "expectedRevision and quantity are required.");
        var entry = await RequireRecord(campaignId, characterId, entryId, ct);
        return await store.WithCharacterLockAsync(campaignId, entry.CatalogEntryId, characterId, async () =>
        {
            await characters.RequireAsync(subject, campaignId, characterId, true, ct);
            entry = await RequireRecord(campaignId, characterId, entryId, ct);
            var definition = await catalogStore.GetAsync(campaignId, entry.CatalogEntryId, ct) ?? throw NotFound(entryId);
            var quantity = ValidateQuantity(definition, request.Quantity, false);
            if (!await store.UpdateQuantityAsync(campaignId, characterId, entryId, quantity, request.ExpectedRevision.Value, ct)) throw Conflict(entryId, "revision_conflict");
            entry.Quantity = quantity;
            entry.MetadataRevision = request.ExpectedRevision.Value + 1;
            await PruneLocal(campaignId, entry, definition, ct);
            return await BuildEnvelope(entry, definition, ct);
        }, ct);
    }

    public async Task<CharacterCatalogEntryEnvelope> UpdateAttributesAsync(Subject? subject, int campaignId, Guid characterId, Guid entryId, CharacterCatalogAttributesUpdateRequest request, CancellationToken ct)
    {
        await characters.RequireAsync(subject, campaignId, characterId, true, ct);
        if (request.ExpectedRevision is not > 0 || request.Attributes is null) throw BadRequest("invalid_content", "expectedRevision and attributes are required.");
        var initial = await RequireRecord(campaignId, characterId, entryId, ct);
        return await store.WithCharacterLockAsync(campaignId, initial.CatalogEntryId, characterId, async () =>
        {
            await characters.RequireAsync(subject, campaignId, characterId, true, ct);
            var entry = await RequireRecord(campaignId, characterId, entryId, ct);
            var definition = await catalogStore.GetAsync(campaignId, entry.CatalogEntryId, ct) ?? throw NotFound(entryId);
            if (TCatalog.HasQuantity && definition.QuantityUnit != QuantityUnit.Single) throw BadRequest("stack_state_not_supported", "Stackable items cannot have character attributes.");
            var current = await ReadLocalContent(campaignId, entry, ct);
            if (current.ContentRevision != request.ExpectedRevision) throw Conflict(entryId, "content_revision_conflict");
            var sourceRaw = await catalog.GetDefinitionContentForCharacterAsync(campaignId, definition.Id, ct);
            var schema = await catalog.GetSchemaForCharacterAsync(campaignId, ct);
            var source = CatalogAttributeValues.FilterReadable(sourceRaw.Data.Attributes, schema.Data);
            var attributes = ValidateLocalAttributes(request.Attributes, schema.Data, current.Data.Attributes, source);
            var result = await content.ReplaceAsync(LocalCollection, campaignId, entryId, request.ExpectedRevision.Value, current.Data with { Attributes = attributes }, ct);
            if (result is null) throw Conflict(entryId, "content_revision_conflict");
            return await BuildEnvelope(entry, definition, ct, result);
        }, ct);
    }

    public async Task<SetSkillActiveResponse> SetSkillActiveAsync(Subject? subject, int campaignId, Guid characterId, SetSkillActiveRequest request, CancellationToken ct)
    {
        await characters.RequireAsync(subject, campaignId, characterId, true, ct);
        if (typeof(TCatalog) != typeof(SkillCatalog))
            throw BadRequest("invalid_command", "SetSkillActive is only available for skills.");
        if (request.Command != "SetSkillActive" || request.SkillEntryId is not { } entryId || entryId == Guid.Empty || request.Active is null || request.ExpectedContentRevision is not > 0)
            throw BadRequest("invalid_command", "command, skillEntryId, active, and a positive expectedContentRevision are required.");

        var entry = await RequireRecord(campaignId, characterId, entryId, ct);
        if (entry.CampaignId != campaignId || entry.CharacterId != characterId)
            throw NotFound(entryId);
        return await store.WithCharacterLockAsync<SetSkillActiveResponse>(campaignId, entry.CatalogEntryId, characterId, async () =>
        {
            await characters.RequireAsync(subject, campaignId, characterId, true, ct);
            var currentEntry = await RequireRecord(campaignId, characterId, entryId, ct);
            if (currentEntry.CampaignId != campaignId || currentEntry.CharacterId != characterId ||
                currentEntry.CatalogEntryId != entry.CatalogEntryId)
                throw NotFound(entryId);
            var current = await ReadLocalContent(campaignId, currentEntry, ct);
            if (current.ContentRevision != request.ExpectedContentRevision)
                throw Conflict(entryId, "content_revision_conflict");
            var definitionContent = await content.GetAsync<CatalogContent>(SkillCatalog.ContentsCollection, campaignId, currentEntry.CatalogEntryId, ct)
                ?? throw new DomainException(503, "content_unavailable", "The published skill content is unavailable.", currentEntry.CatalogEntryId);
            var activation = definitionContent.Data.SkillActivation;
            if (activation is not { IsSwitchable: true })
                throw BadRequest("skill_not_switchable", "This skill does not support activation.");
            if (current.Data.IsActive == request.Active.Value)
                return new SetSkillActiveResponse(entryId, current.Data.IsActive, current.ContentRevision);
            AppliedModifier[] applied = [];
            if (request.Active.Value)
            {
                var formulaIds = activation.Modifiers.Select(modifier => modifier.FormulaId).Distinct().ToArray();
                if (formulaIds.Length > 0) await store.LockFormulasAsync(campaignId, formulaIds, ct);
                applied = await catalog.SnapshotSkillActivationAsync(campaignId, entryId, activation, ct);
            }
            var updated = current.Data with { IsActive = request.Active.Value, AppliedModifiers = applied };
            var result = await content.ReplaceAsync(LocalCollection, campaignId, entryId, current.ContentRevision, updated, ct);
            if (result is null) throw Conflict(entryId, "content_revision_conflict");
            return new SetSkillActiveResponse(entryId, result.Data.IsActive, result.ContentRevision);
        }, ct);
    }

    public async Task DeleteAsync(Subject? subject, int campaignId, Guid characterId, Guid entryId, long expectedRevision, CancellationToken ct)
    {
        await characters.RequireAsync(subject, campaignId, characterId, true, ct);
        if (expectedRevision < 1) throw BadRequest("invalid_revision", "expectedRevision must be at least 1.");
        var entry = await RequireRecord(campaignId, characterId, entryId, ct);
        await store.WithCharacterLockAsync(campaignId, entry.CatalogEntryId, characterId, async () =>
        {
            await characters.RequireAsync(subject, campaignId, characterId, true, ct);
            if (!await store.DeleteAsync(campaignId, characterId, entryId, expectedRevision, ct)) throw Conflict(entryId, "revision_conflict");
            if (!TCatalog.HasQuantity)
                await DeleteLocalContentAsync(campaignId, entryId, ct);
            return true;
        }, ct);
    }

    private async Task<CharacterCatalogEntryEnvelope> BuildEnvelope(CharacterCatalogEntry<TCatalog> entry, CatalogEntry<TCatalog> definition, CancellationToken ct, ContentEnvelope<CharacterCatalogContent>? knownLocal = null)
    {
        var schema = await catalog.GetSchemaForCharacterAsync(entry.CampaignId, ct);
        var definitionContent = await catalog.GetDefinitionContentForCharacterAsync(entry.CampaignId, definition.Id, ct);
        var source = CatalogAttributeValues.FilterReadable(definitionContent.Data.Attributes, schema.Data);
        CatalogAttributeValue[] explicitAttributes;
        long localRevision;
        bool? isActive = null;
        if (TCatalog.HasQuantity && definition.QuantityUnit != QuantityUnit.Single)
        {
            explicitAttributes = [];
            localRevision = 0;
        }
        else
        {
            var local = knownLocal ?? await ReadLocalContent(entry.CampaignId, entry, ct);
            explicitAttributes = CatalogAttributeValues.FilterReadable(local.Data.Attributes, schema.Data);
            localRevision = local.ContentRevision;
            if (!TCatalog.HasQuantity) isActive = local.Data.IsActive;
        }
        var effective = BuildEffectiveAttributes(source, explicitAttributes);
        return new CharacterCatalogEntryEnvelope(ToDto(entry), ToDto(definition), definitionContent.Data.Description, effective, explicitAttributes, definitionContent.ContentRevision, localRevision)
        {
            IsActive = TCatalog.HasQuantity ? null : isActive
        };
    }
    private async Task<ContentEnvelope<CharacterCatalogContent>> ReadLocalContent(int campaignId, CharacterCatalogEntry<TCatalog> entry, CancellationToken ct) =>
        await content.GetAsync<CharacterCatalogContent>(LocalCollection, campaignId, entry.Id, ct)
        ?? throw new DomainException(503, "content_unavailable", "The published character content is unavailable.", entry.Id);
    private async Task CreateLocalContent(int campaignId, Guid id, CatalogAttributeValue[] values, CancellationToken ct)
    {
        await content.CreateAsync(LocalCollection, campaignId, id, new CharacterCatalogContent(values), ct);
    }

    internal Task CreateGeneratedLocalContentAsync(int campaignId, Guid id, CancellationToken ct) =>
        CreateLocalContent(campaignId, id, [], ct);
    private async Task DeleteLocalContentAsync(int campaignId, Guid id, CancellationToken ct)
    {
        while (true)
        {
            var current = await content.GetAsync<CharacterCatalogContent>(LocalCollection, campaignId, id, ct);
            if (current is null) return;
            if (await content.DeleteAsync(LocalCollection, campaignId, id, current.ContentRevision, ct)) return;
        }
    }
    private async Task PruneLocal(int campaignId, CharacterCatalogEntry<TCatalog> entry, CatalogEntry<TCatalog> definition, CancellationToken ct)
    {
        if (TCatalog.HasQuantity && definition.QuantityUnit != QuantityUnit.Single) return;
        var current = await ReadLocalContent(campaignId, entry, ct);
        if (current.ContentRevision == 0) return;
        var schema = await catalog.GetSchemaForCharacterAsync(campaignId, ct);
        var pruned = CatalogAttributeValues.FilterReadable(current.Data.Attributes, schema.Data);
        if (pruned.Length != current.Data.Attributes.Length)
            if (await content.ReplaceAsync(LocalCollection, campaignId, entry.Id, current.ContentRevision, current.Data with { Attributes = pruned }, ct) is null) throw Conflict(entry.Id, "content_revision_conflict");
    }
    private static CatalogAttributeValue[] ValidateLocalAttributes(CatalogAttributeValue[] values, CatalogAttributeSchema schema, CatalogAttributeValue[]? previous, CatalogAttributeValue[] source)
    {
        var validated = CatalogAttributeValues.ValidateContent(new CatalogContent(string.Empty, values), schema, previous).Attributes;
        var old = (previous ?? []).Where(x => schema.Definitions.Any(a => a.Id == x.AttributeId)).GroupBy(x => x.Id).ToDictionary(x => x.Key, x => x.First());
        var sourceById = source.ToDictionary(x => x.Id);
        foreach (var value in validated)
        {
            if (sourceById.TryGetValue(value.Id, out var sourceValue))
            {
                if (sourceValue.AttributeId != value.AttributeId) throw BadRequest("attribute_binding_immutable", "A local occurrence cannot change its catalog attribute binding.");
                if (sourceValue.EditLevel != AttributeEditLevel.Character) throw BadRequest("definition_attribute_immutable", "Definition-level catalog attributes cannot be changed on a character entry.");
            }
            if (old.TryGetValue(value.Id, out var existing) && CatalogAttributeValues.IsExactlySame(existing, value)) continue;
            if (value.EditLevel != AttributeEditLevel.Character) throw BadRequest("invalid_edit_level", "Character entries can only change Character-level attributes.");
        }
        return validated;
    }
    private static CatalogAttributeValue[] BuildEffectiveAttributes(CatalogAttributeValue[] source, CatalogAttributeValue[] local)
    {
        var sourceIds = source.Select(x => x.Id).ToHashSet();
        var localById = local.ToDictionary(x => x.Id);
        var effective = source.Select(value => value.EditLevel == AttributeEditLevel.Character && localById.TryGetValue(value.Id, out var explicitValue) && explicitValue.AttributeId == value.AttributeId ? explicitValue : value).ToList();
        effective.AddRange(local.Where(x => !sourceIds.Contains(x.Id)));
        return effective.ToArray();
    }
    private async Task<CharacterCatalogEntry<TCatalog>> RequireRecord(int campaignId, Guid characterId, Guid entryId, CancellationToken ct) => await store.GetAsync(campaignId, characterId, entryId, ct) ?? throw NotFound(entryId);
    internal static bool IsStackable(CatalogEntry<TCatalog> definition) =>
        TCatalog.HasQuantity && definition.QuantityUnit is QuantityUnit.Whole or QuantityUnit.Fractional;

    internal static decimal AddQuantity(decimal current, decimal added)
    {
        try
        {
            var result = checked(current + added);
            if (result - current != added || result - added != current) throw BadRequest("quantity_overflow", "The resulting quantity exceeds the decimal range.");
            return result;
        }
        catch (OverflowException) { throw BadRequest("quantity_overflow", "The resulting quantity exceeds the decimal range."); }
    }

    internal static decimal CombineQuantity(CatalogEntry<TCatalog> definition, decimal current, decimal added)
    {
        var combined = AddQuantity(current, added);
        ValidateExistingQuantity(definition, combined);
        return combined;
    }

    internal static void ValidateExistingQuantity(CatalogEntry<TCatalog> definition, decimal quantity)
    {
        if (definition.QuantityUnit == QuantityUnit.Whole && decimal.Truncate(quantity) != quantity || !definition.AllowNegative && quantity < 0)
            throw BadRequest("invalid_quantity", "Quantity violates the current item policy.");
    }

    private static string OperationScope(Guid characterId) => $"character.{CatalogKind}.{characterId:N}.catalog-add-create";

    private static string FingerprintAdd(Guid definitionId, CharacterCatalogAddRequest request) =>
        Fingerprint(new
        {
            action = "add",
            catalogEntryId = definitionId,
            quantity = request.Quantity,
            attributes = request.Attributes
        });

    private static string FingerprintCreateOwn(CharacterCatalogCreateRequest request)
    {
        var definition = request.Definition!;
        return Fingerprint(new
        {
            action = "create-own",
            quantity = request.Quantity,
            definition = new
            {
                name = definition.Name,
                isHidden = definition.IsHidden,
                quantityUnit = definition.QuantityUnit,
                allowNegative = definition.AllowNegative,
                description = definition.Description,
                attributes = definition.Attributes,
                skillActivation = definition.SkillActivation
            },
            attributes = request.Attributes
        });
    }

    private static string Fingerprint<TPayload>(TPayload payload) =>
        CanonicalJsonFingerprint.Compute(JsonSerializer.SerializeToElement(payload, CampaignJsonOptions.Web));

    private static async Task EnsureLeaseForPublicationAsync(
        Func<CancellationToken, Task> ensureLeaseAsync,
        CancellationToken ct,
        Guid entryId,
        Guid definitionId,
        Guid requestId)
    {
        try { await ensureLeaseAsync(ct); }
        catch (DomainException exception) when (exception.Code == "publication_outcome_unknown")
        {
            throw PublicationOutcomeUnknown(entryId, definitionId, requestId);
        }
    }

    internal static decimal? ValidateQuantity(CatalogEntry<TCatalog> definition, decimal? quantity, bool adding)
    {
        if (!TCatalog.HasQuantity) { if (quantity is not null) throw BadRequest("invalid_quantity", "Skills do not have a quantity."); return null; }
        if (definition.QuantityUnit == QuantityUnit.Single) { if (adding && quantity is null || quantity == 1m) return 1m; throw BadRequest("invalid_quantity", "Single entries always have quantity 1."); }
        if (quantity is null) throw BadRequest("invalid_quantity", "A quantity is required for this item.");
        ValidateExistingQuantity(definition, quantity.Value);
        return quantity;
    }
    private static bool IsSqlWriteFailure(Exception exception) => exception is DbException or DbUpdateException or CampaignStoreException;
    private static DomainException AlreadyPublished(Guid entryId, Guid requestId) => new(409, "already_published", "The resource has already been published.", entryId, requestId);
    private static DomainException ContentAlreadyPrepared(Guid resourceId, Guid requestId) => new(409, "content_already_prepared", "Content for this resource is already prepared.", resourceId, requestId);
    private static DomainException PublicationOutcomeUnknown(Guid entryId, Guid catalogEntryId, Guid requestId) => new(503, "publication_outcome_unknown", "The metadata publication outcome could not be confirmed.", new { entryId, catalogEntryId }, requestId);
    private static CharacterCatalogEntryDto ToDto(CharacterCatalogEntry<TCatalog> x) => new(x.Id, x.CampaignId, x.CharacterId, x.CatalogEntryId, x.Quantity, x.MetadataRevision);
    internal static CatalogEntryDto ToDto(CatalogEntry<TCatalog> x) => new(x.Id, x.CampaignId, x.Name, x.CreatorUserId, x.IsHidden, x.QuantityUnit, x.AllowNegative, x.MetadataRevision);
    private static Guid RequireRequestId(Guid? id) => id is { } value && value != Guid.Empty ? value : throw BadRequest("invalid_request_id", "A non-empty requestId is required.");
    private static DomainException PublicationOutcomeUnknown(Guid requestId) => new(503, "publication_outcome_unknown", "The creation operation outcome could not be confirmed.", resourceId: null, requestId: requestId);
    private static DomainException BadRequest(string code, string message) => new(400, code, message);
    private static DomainException NotFound(Guid id) => new(404, "not_found", "The requested resource was not found.", id);
    private static DomainException Conflict(Guid id, string code) => new(409, code, "The resource revision no longer matches.", id);
}

internal sealed record CharacterCatalogOperationResult(CharacterCatalogAddResponse Result, bool Created);
