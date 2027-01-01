using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.Json.Serialization;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Catalog;

public sealed record BestiaryGroupConfiguration(BestiaryGroup[] Groups);
public sealed record BestiaryGroup(double? Chance, BestiaryAlternative[] Alternatives);
public sealed record BestiaryAlternative(Guid CatalogEntryId, int Weight, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] decimal? Quantity);
public sealed record BestiaryGroupOutput<TAlternative>(double? Chance, TAlternative[] Alternatives);
public sealed record BestiaryGroupEnvelope<TAlternative>(long ContentRevision, BestiaryGroupOutput<TAlternative>[] Groups);
public sealed record BestiaryItemAlternativeOutput(Guid CatalogEntryId, int Weight, decimal? Quantity);
public sealed record BestiarySkillAlternativeOutput(Guid CatalogEntryId, int Weight);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class BestiaryGroupsUpdateRequest
{
    [Required, Range(0, long.MaxValue)] public long? ExpectedRevision { get; init; }
    [Required] public BestiaryGroupInput[]? Groups { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class BestiaryGroupInput
{
    public double? Chance { get; init; }
    [Required] public BestiaryAlternativeInput[]? Alternatives { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class BestiaryAlternativeInput
{
    [Required] public Guid? CatalogEntryId { get; init; }
    [Required, Range(1, int.MaxValue)] public int? Weight { get; init; }
    public JsonElement Quantity { get; init; }
}

public sealed class BestiaryGroupService<TCatalog>(ICreatureAccess creatures, CatalogService<TCatalog> catalog, IContentStore content, IBestiaryCatalogStore<TCatalog> store)
    : IBestiaryGroupOperations where TCatalog : ICatalogType
{
    internal static string Collection => typeof(TCatalog) == typeof(ItemCatalog) ? "bestiaryItemGroups" : "bestiarySkillGroups";

    public async Task<object> GetAsync(Subject? subject, int campaignId, Guid creatureId, CancellationToken ct)
    {
        await creatures.RequireAsync(subject, campaignId, creatureId, ct);
        var current = await Read(campaignId, creatureId, ct);
        return Project(current.ContentRevision, current.Data.Groups);
    }

    public async Task<object> PutAsync(Subject? subject, int campaignId, Guid creatureId, BestiaryGroupsUpdateRequest request, CancellationToken ct)
    {
        await creatures.RequireAsync(subject, campaignId, creatureId, ct);
        if (request.ExpectedRevision is null || request.ExpectedRevision < 0 || request.Groups is null) throw BadRequest("invalid_groups", "expectedRevision and groups are required.");
        var ids = request.Groups.Where(x => x?.Alternatives is not null).SelectMany(x => x!.Alternatives!)
            .Where(x => x?.CatalogEntryId is not null).Select(x => x!.CatalogEntryId!.Value).Where(x => x != Guid.Empty).Distinct().ToArray();
        return await store.WithLocksAsync(campaignId, ids, creatureId, async () =>
        {
            await creatures.RequireAsync(subject, campaignId, creatureId, ct);
            var current = await Read(campaignId, creatureId, ct);
            if (current.ContentRevision != request.ExpectedRevision) throw Conflict(creatureId);
            var groups = new BestiaryGroup[request.Groups.Length];
            for (var i = 0; i < groups.Length; i++)
            {
                var input = request.Groups[i];
                if (input?.Alternatives is not { Length: > 0 }) throw BadRequest("invalid_group", "Each group requires at least one alternative.");
                BestiaryChanceValidation.Validate(input.Chance);
                var alternatives = new BestiaryAlternative[input.Alternatives.Length];
                for (var j = 0; j < alternatives.Length; j++)
                {
                    var alternative = input.Alternatives[j];
                    if (alternative is null || alternative.CatalogEntryId is not { } entryId || entryId == Guid.Empty || alternative.Weight is not > 0)
                        throw BadRequest("invalid_alternative", "Alternatives require a definition and positive weight.");
                    CatalogEntry<TCatalog> definition;
                    try { definition = await catalog.GetVisibleEntryForCharacterAddAsync(subject, campaignId, entryId, ct); }
                    catch (DomainException exception) when (exception.StatusCode == 404)
                    {
                        throw BadRequest("unknown_catalog_entry", "An alternative must reference a definition in this campaign.");
                    }
                    decimal? quantity;
                    if (!TCatalog.HasQuantity)
                    {
                        if (alternative.Quantity.ValueKind != JsonValueKind.Undefined) throw BadRequest("invalid_quantity", "Skills do not have a quantity.");
                        quantity = null;
                    }
                    else
                    {
                        quantity = ParseQuantity(alternative.Quantity);
                        CharacterCatalogService<TCatalog>.ValidateQuantity(definition, quantity, true);
                    }
                    alternatives[j] = new BestiaryAlternative(entryId, alternative.Weight.Value, quantity);
                }
                groups[i] = new BestiaryGroup(input.Chance, alternatives);
            }
            var data = new BestiaryGroupConfiguration(groups);
            var result = await CatalogConfigurationContent.ReplaceAsync(content, Collection, campaignId, creatureId, request.ExpectedRevision.Value, data, ct);
            if (result is null) throw Conflict(creatureId);
            return Project(result.ContentRevision, result.Data.Groups);
        }, ct);
    }

    private static object Project(long revision, BestiaryGroup[] groups)
    {
        if (TCatalog.HasQuantity)
            return new BestiaryGroupEnvelope<BestiaryItemAlternativeOutput>(revision, groups.Select(group =>
                new BestiaryGroupOutput<BestiaryItemAlternativeOutput>(group.Chance, group.Alternatives.Select(alternative =>
                    new BestiaryItemAlternativeOutput(alternative.CatalogEntryId, alternative.Weight, alternative.Quantity)).ToArray())).ToArray());
        return new BestiaryGroupEnvelope<BestiarySkillAlternativeOutput>(revision, groups.Select(group =>
            new BestiaryGroupOutput<BestiarySkillAlternativeOutput>(group.Chance, group.Alternatives.Select(alternative =>
                new BestiarySkillAlternativeOutput(alternative.CatalogEntryId, alternative.Weight)).ToArray())).ToArray());
    }

    private static decimal? ParseQuantity(JsonElement quantity)
    {
        if (quantity.ValueKind is JsonValueKind.Undefined or JsonValueKind.Null) return null;
        if (quantity.ValueKind != JsonValueKind.Number || !quantity.TryGetDecimal(out var value))
            throw BadRequest("invalid_quantity", "Item quantity must be null or a decimal number.");
        return value;
    }

    internal Task<ContentEnvelope<BestiaryGroupConfiguration>> ReadForGenerationAsync(int campaignId, Guid creatureId, CancellationToken ct) =>
        Read(campaignId, creatureId, ct);

    private Task<ContentEnvelope<BestiaryGroupConfiguration>> Read(int campaignId, Guid creatureId, CancellationToken ct) =>
        CatalogConfigurationContent.ReadOrEmptyAsync(content, Collection, campaignId, creatureId, new BestiaryGroupConfiguration([]), ct);

    private static DomainException Conflict(Guid id) => new(409, "content_revision_conflict", "The group configuration revision no longer matches.", id);
    private static DomainException BadRequest(string code, string message) => new(400, code, message);
}

public interface IBestiaryGroupOperations
{
    Task<object> GetAsync(Subject? subject, int campaignId, Guid creatureId, CancellationToken ct);
    Task<object> PutAsync(Subject? subject, int campaignId, Guid creatureId, BestiaryGroupsUpdateRequest request, CancellationToken ct);
}
