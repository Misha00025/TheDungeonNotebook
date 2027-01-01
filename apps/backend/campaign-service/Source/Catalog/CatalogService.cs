using System.Data.Common;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Operations;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Computation;

namespace Tdn.Campaigns.Catalog;

public sealed class CatalogService<TCatalog>(
    ICampaignAccess campaigns,
    ICatalogStore<TCatalog> store,
    IContentStore content,
    ICharacterCatalogStore<TCatalog> characterCatalog,
    RedisOperationExecutor? operations = null,
    SkillModifiers? skillModifiers = null,
    IBestiaryCatalogStore<TCatalog>? bestiaryChoices = null) where TCatalog : ICatalogType
{
    private SkillModifiers SkillModifierService => skillModifiers ?? throw new InvalidOperationException("Skill modifier handling is available only for skills.");
    private static string SchemaCollection => TCatalog.AttributeDefinitionsCollection;
    private static string ContentCollection => TCatalog.ContentsCollection;
    private static string OperationScope => typeof(TCatalog) == typeof(ItemCatalog)
        ? "catalog.items.create"
        : "catalog.skills.create";

    public async Task<CatalogAttributeSchemaEnvelope> GetAttributesAsync(Subject? subject, int campaignId, CancellationToken ct)
    {
        await campaigns.GetAccessAsync(subject, campaignId, ct);
        return await ReadSchema(campaignId, ct);
    }

    public async Task<CatalogAttributeSchemaEnvelope> UpdateAttributesAsync(Subject? subject, int campaignId, CatalogAttributesUpdateRequest request, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        if (request.ExpectedRevision is null || request.ExpectedRevision < 0 || request.Definitions is null) throw BadRequest("invalid_schema", "expectedRevision and definitions are required.");
        var current = await ReadRawSchema(campaignId, ct);
        if (current.ContentRevision != request.ExpectedRevision) throw Conflict(campaignId, "content_revision_conflict");
        var schema = new CatalogAttributeSchema(BuildDefinitions(request.Definitions, current.Data.Definitions));
        ContentEnvelope<CatalogAttributeSchema>? result;
        if (request.ExpectedRevision == 0)
        {
            try { result = await content.CreateAsync(SchemaCollection, campaignId, Guid.Empty, schema, ct); }
            catch (ContentAlreadyPreparedException) { throw Conflict(campaignId, "content_revision_conflict"); }
        }
        else result = await content.ReplaceAsync(SchemaCollection, campaignId, Guid.Empty, request.ExpectedRevision.Value, schema, ct);
        return result is null ? throw Conflict(campaignId, "content_revision_conflict") : new(campaignId, result.ContentRevision, result.Data);
    }

    public async Task<IReadOnlyList<CatalogEntryDto>> ListAsync(Subject? subject, int campaignId, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        return (await store.ListAsync(campaignId, ct)).Where(x => CanRead(access, x)).Select(ToDto).ToArray();
    }

    public async Task<CatalogEntryDto> GetAsync(Subject? subject, int campaignId, Guid id, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        var entry = await RequireEntry(campaignId, id, ct);
        if (!CanRead(access, entry)) throw NotFound();
        return ToDto(entry);
    }

    public async Task<CatalogCreateResult> CreateAsync(Subject? subject, int campaignId, CatalogCreateRequest request, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        var command = await PrepareSharedCreationAsync(access, campaignId, request, ct);
        var fingerprint = Fingerprint(command);
        var operationExecutor = operations ?? throw new InvalidOperationException("The Redis operation executor is required for shared catalog creation.");
        return await operationExecutor.ExecuteAsync(
            OperationScope,
            campaignId,
            access.Subject,
            command.RequestId,
            fingerprint,
            (resourceId, ensureLeaseAsync, token) =>
                PublishSharedCreationAsync(access.Subject, campaignId, command, resourceId, ensureLeaseAsync, token),
            ct);
    }

    private async Task<SharedCatalogCreation> PrepareSharedCreationAsync(CampaignAccess access, int campaignId, CatalogCreateRequest request, CancellationToken ct)
    {
        var requestId = RequireRequestId(request.RequestId);
        var metadata = ValidateMetadata(request.Name, request.QuantityUnit, request.AllowNegative);
        if (request.IsHidden is null || request.Description is null || request.Attributes is null) throw BadRequest("invalid_content", "Required fields are missing.");
        if (typeof(TCatalog) == typeof(ItemCatalog) && HasNonEmptySkillActivation(request.SkillActivation)) throw BadRequest("invalid_content", "skillActivation is only supported for skills.");
        var schema = await ReadSchema(campaignId, ct);
        var activation = typeof(TCatalog) == typeof(SkillCatalog) ? request.SkillActivation : null;
        var data = CatalogAttributeValues.ValidateContent(new CatalogContent(request.Description, request.Attributes) { SkillActivation = activation }, schema.Data, null);
        if (typeof(TCatalog) == typeof(SkillCatalog))
            SkillModifiers.ValidateStructure(request.SkillActivation);
        return new SharedCatalogCreation(
            requestId,
            request.Name!,
            access.Subject.Type == SubjectType.User ? access.Subject.Id : null,
            request.IsHidden.Value,
            metadata.Unit,
            metadata.Negative,
            data,
            schema);
    }

    private async Task<CatalogCreateResult> PublishSharedCreationAsync(
        Subject subject,
        int campaignId,
        SharedCatalogCreation command,
        Guid resourceId,
        Func<CancellationToken, Task> ensureLeaseAsync,
        CancellationToken ct)
    {
        var formulaIds = (command.Content.SkillActivation?.Modifiers ?? []).Select(x => x.FormulaId).Distinct().ToArray();
        async Task<CatalogCreateResult> PublishAsync(bool validateSkill)
        {
            if (validateSkill)
            {
                var latestAccess = await campaigns.GetAccessAsync(subject, campaignId, ct);
                EnsureAdmin(latestAccess);
                if (formulaIds.Length > 0) await characterCatalog.LockFormulasAsync(campaignId, formulaIds, ct);
                if (command.Content.SkillActivation is not null)
                    await SkillModifierService.ValidateAsync(campaignId, command.Content.SkillActivation, ct);
            }
            await ensureLeaseAsync(ct);
            ContentEnvelope<CatalogContent> prepared;
            try { prepared = await content.CreateAsync(ContentCollection, campaignId, resourceId, command.Content, ct); }
            catch (ContentAlreadyPreparedException)
            {
                throw new DomainException(503, "publication_outcome_unknown", "The catalog creation outcome could not be confirmed.", resourceId, command.RequestId);
            }

            await ensureLeaseAsync(ct);
            var entity = new CatalogEntry<TCatalog>
            {
                Id = resourceId,
                CampaignId = campaignId,
                Name = command.Name,
                CreatorUserId = command.CreatorUserId,
                IsHidden = command.IsHidden,
                QuantityUnit = command.QuantityUnit,
                AllowNegative = command.AllowNegative
            };
            try
            {
                var metadata = await store.CreateAsync(entity, ct);
                return new(ToDto(metadata), ToEnvelope(prepared, CatalogAttributeValues.FilterReadable(prepared.Data, command.Schema.Data)));
            }
            catch (DuplicateResourceException) { throw AlreadyPublished(resourceId, command.RequestId); }
            catch (OperationCanceledException) { throw; }
            catch (Exception exception) when (exception is DbException or DbUpdateException or CampaignStoreException)
            {
                throw new DomainException(503, "publication_outcome_unknown", "The metadata publication outcome could not be confirmed.", resourceId, command.RequestId);
            }
        }
        if (typeof(TCatalog) != typeof(SkillCatalog)) return await PublishAsync(false);
        return await characterCatalog.WithSkillDefinitionGuardAsync(campaignId, null, () => PublishAsync(true), ct);
    }

    public async Task<CatalogEntryDto> UpdateMetadataAsync(Subject? subject, int campaignId, Guid id, CatalogMetadataUpdateRequest request, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        await RequireWritable(access, campaignId, id, ct);
        if (request.ExpectedRevision is not > 0) throw BadRequest("invalid_revision", "expectedRevision must be at least 1.");
        return await characterCatalog.WithDefinitionLockAsync(campaignId, id, async () =>
        {
            var currentAccess = await campaigns.GetAccessAsync(subject, campaignId, ct);
            var current = await RequireWritable(currentAccess, campaignId, id, ct);
            if (current.MetadataRevision != request.ExpectedRevision) throw Conflict(id, "revision_conflict");
            var hidden = request.IsHidden ?? current.IsHidden;
            if (!currentAccess.IsAdmin && hidden != current.IsHidden) throw Forbidden();
            var metadata = ValidateMetadata(request.Name, request.QuantityUnit ?? current.QuantityUnit, request.AllowNegative ?? current.AllowNegative);
            var attached = await characterCatalog.ListByCatalogEntryAsync(campaignId, id, ct);
            var policyChanged = current.QuantityUnit != metadata.Unit || current.AllowNegative != metadata.Negative;
            if (policyChanged && attached.Count > 0 && current.QuantityUnit != metadata.Unit && (current.QuantityUnit == QuantityUnit.Single || metadata.Unit == QuantityUnit.Single))
                throw Conflict(id, "quantity_policy_conflict");
            if (policyChanged && attached.Any(x => !QuantityMatchesPolicy(x.Quantity, metadata.Unit, metadata.Negative))) throw Conflict(id, "quantity_policy_conflict");
            if (!await store.UpdateAsync(campaignId, id, request.Name!, hidden, metadata.Unit, metadata.Negative, request.ExpectedRevision.Value, ct))
            {
                if (await store.GetAsync(campaignId, id, ct) is null) throw NotFound();
                throw Conflict(id, "revision_conflict");
            }
            await PruneContent(campaignId, id, ct);
            return new CatalogEntryDto(id, campaignId, request.Name!, current.CreatorUserId, hidden, metadata.Unit, metadata.Negative, request.ExpectedRevision.Value + 1);
        }, ct);
    }

    public async Task DeleteAsync(Subject? subject, int campaignId, Guid id, long expectedRevision, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        if (expectedRevision < 1) throw BadRequest("invalid_revision", "expectedRevision must be at least 1.");
        try
        {
            await characterCatalog.WithDefinitionLockAsync(campaignId, id, async () =>
            {
                EnsureAdmin(await campaigns.GetAccessAsync(subject, campaignId, ct));
                var current = await RequireEntry(campaignId, id, ct);
                if (current.MetadataRevision != expectedRevision) throw Conflict(id, "revision_conflict");

                var attached = await characterCatalog.ListByCatalogEntryAsync(campaignId, id, ct);
                foreach (var instance in attached)
                    await DeleteLocalContentAsync(TCatalog.CharacterContentsCollection, campaignId, instance.Id, ct);

                await RemoveGroupReferencesAsync(campaignId, id, ct);
                await RemoveBestiaryReferencesAsync(campaignId, id, ct);
                await DeleteSharedContentAsync(campaignId, id, ct);
                await characterCatalog.DeleteByCatalogEntryAsync(campaignId, id, ct);
                if (bestiaryChoices is not null) await bestiaryChoices.DeleteByDefinitionAsync(campaignId, id, ct);
                if (!await store.DeleteAsync(campaignId, id, expectedRevision, ct))
                {
                    if (await store.GetAsync(campaignId, id, ct) is null) throw NotFound();
                    throw Conflict(id, "revision_conflict");
                }
                return true;
            }, ct);
        }
        catch (OperationCanceledException) { throw; }
        catch (DomainException) { throw; }
        catch (Exception exception) when (exception is DbException or DbUpdateException or CampaignStoreException ||
                                          exception is ContentStoreException { WriteOutcomeUnknown: true })
        {
            throw new DomainException(503, "deletion_outcome_unknown", "The catalog definition deletion outcome could not be confirmed.", id);
        }
    }

    public async Task<CatalogContentEnvelope> GetContentAsync(Subject? subject, int campaignId, Guid id, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        if (!CanRead(access, await RequireEntry(campaignId, id, ct))) throw NotFound();
        var raw = await ReadRawContent(campaignId, id, ct);
        var schema = await ReadSchema(campaignId, ct);
        var filtered = CatalogAttributeValues.FilterReadable(raw.Data, schema.Data);
        return ToEnvelope(raw, filtered);
    }

    public async Task<CatalogContentEnvelope> UpdateContentAsync(Subject? subject, int campaignId, Guid id, CatalogContentUpdateRequest request, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        await RequireWritable(access, campaignId, id, ct);
        if (request.ExpectedRevision is not > 0 || request.Description is null || request.Attributes is null) throw BadRequest("invalid_content", "Required fields are missing.");
        if (typeof(TCatalog) == typeof(ItemCatalog) && HasNonEmptySkillActivation(request.SkillActivation)) throw BadRequest("invalid_content", "skillActivation is only supported for skills.");

        async Task<CatalogContentEnvelope> UpdateAsync(bool validateSkill)
        {
            var current = await ReadRawContent(campaignId, id, ct);
            if (current.ContentRevision != request.ExpectedRevision) throw Conflict(id, "content_revision_conflict");
            var schema = await ReadSchema(campaignId, ct);
            var activation = validateSkill ? request.SkillActivation ?? current.Data.SkillActivation : null;
            if (validateSkill)
            {
                var formulaIds = (current.Data.SkillActivation?.Modifiers ?? [])
                    .Concat(activation?.Modifiers ?? [])
                    .Where(modifier => modifier is not null)
                    .Select(modifier => modifier.FormulaId)
                    .Distinct()
                    .ToArray();
                if (formulaIds.Length > 0) await characterCatalog.LockFormulasAsync(campaignId, formulaIds, ct);
            }
            var data = CatalogAttributeValues.ValidateContent(
                new CatalogContent(request.Description, request.Attributes) { SkillActivation = activation },
                schema.Data, current.Data.Attributes);
            if (validateSkill)
            {
                if (activation is not null) await SkillModifierService.ValidateAsync(campaignId, activation, ct);
            }
            var result = await content.ReplaceAsync(ContentCollection, campaignId, id, request.ExpectedRevision.Value, data, ct);
            return result is null ? throw Conflict(id, "content_revision_conflict") : ToEnvelope(result, CatalogAttributeValues.FilterReadable(result.Data, schema.Data));
        }

        if (typeof(TCatalog) != typeof(SkillCatalog)) return await UpdateAsync(false);
        return await characterCatalog.WithSkillDefinitionGuardAsync(campaignId, id, async () =>
        {
            var currentAccess = await campaigns.GetAccessAsync(subject, campaignId, ct);
            await RequireWritable(currentAccess, campaignId, id, ct);
            return await UpdateAsync(true);
        }, ct);
    }

    public async Task<CatalogEntry<TCatalog>> GetVisibleEntryForCharacterAddAsync(Subject? subject, int campaignId, Guid id, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        var entry = await RequireEntry(campaignId, id, ct);
        return CanRead(access, entry) ? entry : throw NotFound();
    }

    public async Task<CatalogDefinitionPreparation<TCatalog>> PrepareCharacterOwnedEntryAsync(Subject? subject, int campaignId, CatalogCreateRequest request, Guid definitionId, CancellationToken ct)
    {
        var access = await RequireCharacterOwnedCreationAccessAsync(subject, campaignId, request.IsHidden, ct);
        var metadata = ValidateMetadata(request.Name, request.QuantityUnit, request.AllowNegative);
        if (request.Description is null || request.Attributes is null) throw BadRequest("invalid_content", "Required fields are missing.");
        if (typeof(TCatalog) == typeof(ItemCatalog) && HasNonEmptySkillActivation(request.SkillActivation)) throw BadRequest("invalid_content", "skillActivation is only supported for skills.");
        if (await store.GetAsync(campaignId, definitionId, ct) is not null) throw AlreadyPublished(definitionId);
        var schema = await ReadSchema(campaignId, ct);
        var activation = typeof(TCatalog) == typeof(SkillCatalog) ? request.SkillActivation : null;
        var data = CatalogAttributeValues.ValidateContent(new CatalogContent(request.Description, request.Attributes) { SkillActivation = activation }, schema.Data, null);
        return new(new CatalogEntry<TCatalog> { Id = definitionId, CampaignId = campaignId, Name = request.Name!, CreatorUserId = access.Subject.Type == SubjectType.User ? access.Subject.Id : null, IsHidden = request.IsHidden is true, QuantityUnit = metadata.Unit, AllowNegative = metadata.Negative }, data, schema);
    }

    public async Task<CampaignAccess> RequireCharacterOwnedCreationAccessAsync(Subject? subject, int campaignId, bool? isHidden, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        if (isHidden is null || !access.IsAdmin && !isHidden.Value) throw Forbidden();
        return access;
    }

    public void ValidateSkillActivationStructure(SkillActivation? activation)
    {
        if (typeof(TCatalog) == typeof(SkillCatalog))
            SkillModifiers.ValidateStructure(activation);
    }

    private static bool HasNonEmptySkillActivation(SkillActivation? activation) =>
        activation is not null && (activation.IsSwitchable || activation.Modifiers is null || activation.Modifiers.Length > 0);

    public async Task<CatalogAttributeSchemaEnvelope> GetSchemaForCharacterAsync(int campaignId, CancellationToken ct) => await ReadSchema(campaignId, ct);

    public async Task ValidateSkillActivationAsync(int campaignId, SkillActivation? activation, CancellationToken ct)
    {
        if (activation is not null)
            await SkillModifierService.ValidateAsync(campaignId, activation, ct);
    }

    public Task<AppliedModifier[]> SnapshotSkillActivationAsync(int campaignId, Guid entryId, SkillActivation activation, CancellationToken ct)
    {
        if (typeof(TCatalog) != typeof(SkillCatalog))
            throw new InvalidOperationException("Skill modifier snapshots are available only for skills.");
        return SkillModifierService.SnapshotAsync(campaignId, entryId, activation, ct);
    }

    public async Task<ContentEnvelope<CatalogContent>> GetDefinitionContentForCharacterAsync(int campaignId, Guid id, CancellationToken ct)
    {
        var raw = await ReadRawContent(campaignId, id, ct);
        var schema = await ReadSchema(campaignId, ct);
        return raw with { Data = CatalogAttributeValues.FilterReadable(raw.Data, schema.Data) };
    }

    private async Task<ContentEnvelope<CatalogContent>> ReadRawContent(int campaignId, Guid id, CancellationToken ct) => await content.GetAsync<CatalogContent>(ContentCollection, campaignId, id, ct) ?? throw new DomainException(503, "content_unavailable", "The published content is unavailable.", id);
    private async Task PruneContent(int campaignId, Guid id, CancellationToken ct)
    {
        var current = await ReadRawContent(campaignId, id, ct);
        var schema = await ReadSchema(campaignId, ct);
        var data = CatalogAttributeValues.FilterReadable(current.Data, schema.Data);
        if (data.Attributes.Length != current.Data.Attributes.Length)
            if (await content.ReplaceAsync(ContentCollection, campaignId, id, current.ContentRevision, data, ct) is null) throw Conflict(id, "content_revision_conflict");
    }
    private async Task DeleteLocalContentAsync(string collection, int campaignId, Guid resourceId, CancellationToken ct)
    {
        while (true)
        {
            var current = await content.GetAsync<CharacterCatalogContent>(collection, campaignId, resourceId, ct);
            if (current is null) return;
            if (await content.DeleteAsync(collection, campaignId, resourceId, current.ContentRevision, ct)) return;
        }
    }
    private async Task DeleteSharedContentAsync(int campaignId, Guid id, CancellationToken ct)
    {
        while (true)
        {
            var current = await content.GetAsync<CatalogContent>(ContentCollection, campaignId, id, ct);
            if (current is null) return;
            if (await content.DeleteAsync(ContentCollection, campaignId, id, current.ContentRevision, ct)) return;
        }
    }
    private async Task RemoveGroupReferencesAsync(int campaignId, Guid id, CancellationToken ct)
    {
        while (true)
        {
            var current = await content.GetAsync<CatalogGroupConfiguration>(TCatalog.GroupsCollection, campaignId, Guid.Empty, ct);
            if (current is null) return;
            var groups = current.Data.Groups
                .Select(group => group.EntryIds.Contains(id) ? group with { EntryIds = group.EntryIds.Where(entryId => entryId != id).ToArray() } : group)
                .ToArray();
            if (groups.Zip(current.Data.Groups).All(pair => ReferenceEquals(pair.First, pair.Second) || pair.First == pair.Second)) return;
            if (await CatalogConfigurationContent.ReplaceAsync(content, TCatalog.GroupsCollection, campaignId, Guid.Empty, current.ContentRevision,
                    new CatalogGroupConfiguration(groups), ct) is not null) return;
        }
    }

    private async Task RemoveBestiaryReferencesAsync(int campaignId, Guid id, CancellationToken ct)
    {
        var collection = BestiaryGroupService<TCatalog>.Collection;
        foreach (var listed in await content.ListAsync<BestiaryGroupConfiguration>(collection, campaignId, ct))
        {
            while (true)
            {
                var current = await content.GetAsync<BestiaryGroupConfiguration>(collection, campaignId, listed.ResourceId, ct);
                if (current is null) break;
                var groups = current.Data.Groups.Select(group => group with
                {
                    Alternatives = group.Alternatives.Where(x => x.CatalogEntryId != id).ToArray()
                }).Where(group => group.Alternatives.Length > 0).ToArray();
                if (groups.Length == current.Data.Groups.Length && groups.Zip(current.Data.Groups).All(x => x.First.Alternatives.Length == x.Second.Alternatives.Length))
                    break;
                if (await CatalogConfigurationContent.ReplaceAsync(content, collection, campaignId, current.ResourceId, current.ContentRevision, new BestiaryGroupConfiguration(groups), ct) is not null)
                    break;
            }
        }
    }
    private async Task<CatalogAttributeSchemaEnvelope> ReadSchema(int campaignId, CancellationToken ct)
    {
        var raw = await ReadRawSchema(campaignId, ct);
        return new(campaignId, raw.ContentRevision, new CatalogAttributeSchema(raw.Data.Definitions.ToArray()));
    }
    private async Task<ContentEnvelope<CatalogAttributeSchema>> ReadRawSchema(int campaignId, CancellationToken ct) => await content.GetAsync<CatalogAttributeSchema>(SchemaCollection, campaignId, Guid.Empty, ct) ?? new ContentEnvelope<CatalogAttributeSchema>(campaignId, Guid.Empty, 0, new CatalogAttributeSchema([]));

    private static CatalogAttributeDefinition[] BuildDefinitions(CatalogAttributeDefinitionInput[] inputs, CatalogAttributeDefinition[] previous)
    {
        var old = previous.ToDictionary(x => x.Id);
        var seen = new HashSet<Guid>();
        var output = new List<CatalogAttributeDefinition>();
        foreach (var input in inputs)
        {
            if (input is null || string.IsNullOrWhiteSpace(input.Title) || string.IsNullOrWhiteSpace(input.TypeKey) || input.Options is null) throw BadRequest("invalid_definition", "Definition fields are required.");
            var options = ValidateOptions(input.TypeKey, input.Options);
            var id = input.Id ?? Guid.NewGuid();
            if (id == Guid.Empty || !seen.Add(id)) throw BadRequest("invalid_definition_id", "Definition IDs must be non-empty and unique.");
            if (input.Id is not null && !old.ContainsKey(id)) throw BadRequest("unknown_attribute", "The definition ID is unknown.");
            output.Add(new(id, input.Title, input.TypeKey, options));
        }
        return output.ToArray();
    }
    private static ChoiceOption[] ValidateOptions(string type, ChoiceOption[] options)
    {
        if (type is not ("integer" or "number" or "string" or "boolean" or "singleChoice" or "multiChoice")) throw BadRequest("invalid_type_key", "typeKey is unknown.");
        if (type is not ("singleChoice" or "multiChoice") && options.Length != 0) throw BadRequest("invalid_options", "Options are only valid for choice types.");
        var keys = new HashSet<string>(StringComparer.Ordinal);
        if (options.Any(x => x is null || string.IsNullOrWhiteSpace(x.OptionKey) || x.Title is null || !keys.Add(x.OptionKey))) throw BadRequest("invalid_options", "Choice option keys must be unique and non-empty.");
        return options.ToArray();
    }
    private static (QuantityUnit? Unit, bool Negative) ValidateMetadata(string? name, QuantityUnit? unit, bool? negative)
    {
        if (string.IsNullOrWhiteSpace(name)) throw BadRequest("invalid_name", "A non-whitespace name is required.");
        if (negative is null) throw BadRequest("invalid_metadata", "allowNegative is required.");
        if (TCatalog.HasQuantity)
        {
            if (unit is null || !Enum.IsDefined(unit.Value)) throw BadRequest("invalid_quantity_unit", "Items require a known quantityUnit.");
            return (unit, negative.Value);
        }
        if (unit is not null || negative.Value) throw BadRequest("invalid_quantity_unit", "Skills require quantityUnit=null and allowNegative=false.");
        return (null, false);
    }
    private static bool QuantityMatchesPolicy(decimal? quantity, QuantityUnit? unit, bool allowNegative) =>
        quantity is not null && (allowNegative || quantity.Value >= 0) && (unit switch
        {
            QuantityUnit.Whole => decimal.Truncate(quantity.Value) == quantity.Value,
            QuantityUnit.Single => quantity.Value == 1,
            QuantityUnit.Fractional => true,
            _ => false
        });

    private async Task<CatalogEntry<TCatalog>> RequireWritable(CampaignAccess access, int campaignId, Guid id, CancellationToken ct)
    {
        var entry = await RequireEntry(campaignId, id, ct);
        EnsureWritable(access, entry);
        return entry;
    }
    private static void EnsureWritable(CampaignAccess access, CatalogEntry<TCatalog> entry)
    {
        if (!CanRead(access, entry)) throw NotFound();
        if (!access.IsAdmin && (access.Subject.Type != SubjectType.User || entry.CreatorUserId != access.Subject.Id)) throw Forbidden();
    }
    private async Task<CatalogEntry<TCatalog>> RequireEntry(int campaignId, Guid id, CancellationToken ct) => await store.GetAsync(campaignId, id, ct) ?? throw NotFound();
    private static CatalogContentEnvelope ToEnvelope(ContentEnvelope<CatalogContent> raw, CatalogContent data) => new(raw.CampaignId, raw.ResourceId, raw.ContentRevision, data);
    private static string Fingerprint(SharedCatalogCreation command)
    {
        var payload = JsonSerializer.SerializeToElement(new
        {
            command.Name,
            command.IsHidden,
            command.QuantityUnit,
            command.AllowNegative,
            command.Content.Description,
            command.Content.Attributes,
            command.Content.SkillActivation
        }, CampaignJsonOptions.Web);
        return CanonicalJsonFingerprint.Compute(payload);
    }
    private static CatalogEntryDto ToDto(CatalogEntry<TCatalog> entry) => new(entry.Id, entry.CampaignId, entry.Name, entry.CreatorUserId, entry.IsHidden, entry.QuantityUnit, entry.AllowNegative, entry.MetadataRevision);
    private static bool CanRead(CampaignAccess access, CatalogEntry<TCatalog> entry) => !entry.IsHidden || access.IsAdmin || access.Subject.Type == SubjectType.User && entry.CreatorUserId == access.Subject.Id;
    private static Guid RequireRequestId(Guid? id) => id is { } value && value != Guid.Empty ? value : throw BadRequest("invalid_request_id", "A non-empty requestId is required.");
    private static void EnsureAdmin(CampaignAccess access) { if (!access.IsAdmin) throw Forbidden(); }
    private static DomainException BadRequest(string code, string message) => new(400, code, message);
    private static DomainException Forbidden() => new(403, "forbidden", "The operation is not permitted.");
    private static DomainException NotFound() => new(404, "not_found", "The requested resource was not found.");
    private static DomainException Conflict(object id, string code) => new(409, code, "The resource revision no longer matches.", id);
    private static DomainException AlreadyPublished(Guid resourceId, Guid requestId) => new(409, "already_published", "The resource has already been published.", resourceId, requestId);
    private static DomainException AlreadyPublished(Guid id) => new(409, "already_published", "The resource has already been published.", id, id);

    private sealed record SharedCatalogCreation(
        Guid RequestId,
        string Name,
        int? CreatorUserId,
        bool IsHidden,
        QuantityUnit? QuantityUnit,
        bool AllowNegative,
        CatalogContent Content,
        CatalogAttributeSchemaEnvelope Schema);
}
