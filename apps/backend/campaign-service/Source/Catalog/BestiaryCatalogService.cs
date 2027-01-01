using System.Text.Json;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Operations;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Catalog;

public sealed class BestiaryCatalogService<TCatalog>(
    ICreatureAccess creatures,
    CatalogService<TCatalog> catalog,
    ICatalogStore<TCatalog> definitions,
    IBestiaryCatalogStore<TCatalog> store,
    RedisOperationExecutor operations) : IBestiaryCatalogOperations where TCatalog : ICatalogType
{
    private static string Kind => TCatalog.HasQuantity ? "items" : "skills";

    public async Task<IReadOnlyList<BestiaryChoiceEnvelope>> ListAsync(Subject? subject, int campaignId, Guid creatureId, CancellationToken ct)
    {
        await creatures.RequireAsync(subject, campaignId, creatureId, ct);
        var choices = await store.ListAsync(campaignId, creatureId, ct);
        var result = new List<BestiaryChoiceEnvelope>();
        foreach (var choice in choices)
        {
            var definition = await definitions.GetAsync(campaignId, choice.CatalogEntryId, ct) ?? throw NotFound(choice.Id);
            result.Add(await Project(choice, definition, ct));
        }
        return result;
    }

    public async Task<BestiaryChoiceEnvelope> GetAsync(Subject? subject, int campaignId, Guid creatureId, Guid entryId, CancellationToken ct)
    {
        await creatures.RequireAsync(subject, campaignId, creatureId, ct);
        var choice = await store.GetAsync(campaignId, creatureId, entryId, ct) ?? throw NotFound(entryId);
        var definition = await definitions.GetAsync(campaignId, choice.CatalogEntryId, ct) ?? throw NotFound(entryId);
        return await Project(choice, definition, ct);
    }

    public async Task<(BestiaryChoiceAddResponse Response, bool Created)> AddAsync(Subject? subject, int campaignId, Guid creatureId, BestiaryChoiceAddRequest request, CancellationToken ct)
    {
        await creatures.RequireAsync(subject, campaignId, creatureId, ct);
        if (request.RequestId is not { } requestId || requestId == Guid.Empty || request.CatalogEntryId is not { } definitionId || definitionId == Guid.Empty)
            throw BadRequest("invalid_request", "A non-empty requestId and catalogEntryId are required.");
        if (request.Attributes is null || request.Attributes.Length != 0) throw BadRequest("invalid_attributes", "Authored choices do not have local attributes; attributes must be an empty array.");
        BestiaryChanceValidation.Validate(request.Chance);
        var fingerprint = CanonicalJsonFingerprint.Compute(JsonSerializer.SerializeToElement(new { definitionId, request.Quantity, request.Chance }));
        var response = await operations.ExecuteAsync($"bestiary.{Kind}.{creatureId:N}.add", campaignId, subject!, requestId, fingerprint,
            async (id, ensureLease, token) =>
            {
                return await store.WithLocksAsync(campaignId, definitionId, creatureId, async () =>
                {
                    await creatures.RequireAsync(subject, campaignId, creatureId, token);
                    var definition = await catalog.GetVisibleEntryForCharacterAddAsync(subject, campaignId, definitionId, token);
                    var quantity = CharacterCatalogService<TCatalog>.ValidateQuantity(definition, request.Quantity, true);
                    var existing = await store.GetAsync(campaignId, creatureId, id, token);
                    if (existing is not null) throw new DomainException(409, "already_published", "The resource has already been published.", id, requestId);
                    await ensureLease(token);
                    try
                    {
                        var created = await store.CreateAsync(new BestiaryCatalogChoice<TCatalog>
                        {
                            Id = id,
                            CampaignId = campaignId,
                            CreatureId = creatureId,
                            CatalogEntryId = definitionId,
                            Quantity = quantity,
                            Chance = request.Chance
                        }, token);
                        return new BestiaryChoiceAddResponse(requestId, await Project(created, definition, token));
                    }
                    catch (DuplicateResourceException)
                    {
                        throw new DomainException(409, "already_published", "The resource has already been published.", id, requestId);
                    }
                }, token);
            }, ct);
        return (response, true);
    }

    public async Task<BestiaryChoiceEnvelope> UpdateQuantityAsync(Subject? subject, int campaignId, Guid creatureId, Guid entryId, BestiaryChoiceQuantityRequest request, CancellationToken ct)
    {
        await creatures.RequireAsync(subject, campaignId, creatureId, ct);
        if (!TCatalog.HasQuantity || request.ExpectedRevision is not > 0) throw BadRequest("invalid_quantity", "A positive expectedRevision and item quantity are required.");
        var choice = await store.GetAsync(campaignId, creatureId, entryId, ct) ?? throw NotFound(entryId);
        return await store.WithLocksAsync(campaignId, choice.CatalogEntryId, creatureId, async () =>
        {
            await creatures.RequireAsync(subject, campaignId, creatureId, ct);
            var definition = await definitions.GetAsync(campaignId, choice.CatalogEntryId, ct) ?? throw NotFound(entryId);
            var quantity = CharacterCatalogService<TCatalog>.ValidateQuantity(definition, request.Quantity, false);
            if (!await store.UpdateQuantityAsync(campaignId, creatureId, entryId, quantity, request.ExpectedRevision.Value, ct)) throw Conflict(entryId);
            choice.Quantity = quantity;
            choice.MetadataRevision = request.ExpectedRevision.Value + 1;
            return await Project(choice, definition, ct);
        }, ct);
    }

    public async Task<BestiaryChoiceEnvelope> UpdateChanceAsync(Subject? subject, int campaignId, Guid creatureId, Guid entryId, BestiaryChoiceChanceRequest request, CancellationToken ct)
    {
        await creatures.RequireAsync(subject, campaignId, creatureId, ct);
        if (request.ExpectedRevision is not > 0) throw BadRequest("invalid_revision", "expectedRevision must be positive.");
        BestiaryChanceValidation.Validate(request.Chance);
        var choice = await store.GetAsync(campaignId, creatureId, entryId, ct) ?? throw NotFound(entryId);
        return await store.WithLocksAsync(campaignId, choice.CatalogEntryId, creatureId, async () =>
        {
            await creatures.RequireAsync(subject, campaignId, creatureId, ct);
            var definition = await definitions.GetAsync(campaignId, choice.CatalogEntryId, ct) ?? throw NotFound(entryId);
            if (!await store.UpdateChanceAsync(campaignId, creatureId, entryId, request.Chance, request.ExpectedRevision.Value, ct)) throw Conflict(entryId);
            choice.Chance = request.Chance;
            choice.MetadataRevision = request.ExpectedRevision.Value + 1;
            return await Project(choice, definition, ct);
        }, ct);
    }

    public async Task DeleteAsync(Subject? subject, int campaignId, Guid creatureId, Guid entryId, long revision, CancellationToken ct)
    {
        await creatures.RequireAsync(subject, campaignId, creatureId, ct);
        if (revision < 1) throw BadRequest("invalid_revision", "expectedRevision must be positive.");
        var choice = await store.GetAsync(campaignId, creatureId, entryId, ct) ?? throw NotFound(entryId);
        await store.WithLocksAsync(campaignId, choice.CatalogEntryId, creatureId, async () =>
        {
            await creatures.RequireAsync(subject, campaignId, creatureId, ct);
            if (!await store.DeleteAsync(campaignId, creatureId, entryId, revision, ct)) throw Conflict(entryId);
            return true;
        }, ct);
    }

    private async Task<BestiaryChoiceEnvelope> Project(BestiaryCatalogChoice<TCatalog> choice, CatalogEntry<TCatalog> definition, CancellationToken ct)
    {
        var content = await catalog.GetDefinitionContentForCharacterAsync(choice.CampaignId, definition.Id, ct);
        return new BestiaryChoiceEnvelope(
            new BestiaryChoiceRecord(choice.Id, choice.CampaignId, choice.CreatureId, choice.CatalogEntryId, choice.Quantity, choice.MetadataRevision),
            CharacterCatalogService<TCatalog>.ToDto(definition),
            content.Data.Description,
            content.Data.Attributes,
            content.ContentRevision,
            choice.Chance);
    }

    private static DomainException NotFound(Guid id) => new(404, "not_found", "The requested resource was not found.", id);
    private static DomainException Conflict(Guid id) => new(409, "revision_conflict", "The resource revision no longer matches.", id);
    private static DomainException BadRequest(string code, string message) => new(400, code, message);
}

internal static class BestiaryChanceValidation
{
    public static void Validate(double? chance)
    {
        if (chance is { } value && (!double.IsFinite(value) || value is < 0 or > 1))
            throw new DomainException(400, "invalid_chance", "Chance must be null or a finite number from 0 to 1.");
    }
}

public interface IBestiaryCatalogOperations
{
    Task<IReadOnlyList<BestiaryChoiceEnvelope>> ListAsync(Subject? subject, int campaignId, Guid creatureId, CancellationToken ct);
    Task<BestiaryChoiceEnvelope> GetAsync(Subject? subject, int campaignId, Guid creatureId, Guid entryId, CancellationToken ct);
    Task<(BestiaryChoiceAddResponse Response, bool Created)> AddAsync(Subject? subject, int campaignId, Guid creatureId, BestiaryChoiceAddRequest request, CancellationToken ct);
    Task<BestiaryChoiceEnvelope> UpdateQuantityAsync(Subject? subject, int campaignId, Guid creatureId, Guid entryId, BestiaryChoiceQuantityRequest request, CancellationToken ct);
    Task<BestiaryChoiceEnvelope> UpdateChanceAsync(Subject? subject, int campaignId, Guid creatureId, Guid entryId, BestiaryChoiceChanceRequest request, CancellationToken ct);
    Task DeleteAsync(Subject? subject, int campaignId, Guid creatureId, Guid entryId, long revision, CancellationToken ct);
}
