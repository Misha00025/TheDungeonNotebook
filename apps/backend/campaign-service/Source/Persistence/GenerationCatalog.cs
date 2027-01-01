using Tdn.Campaigns.Access;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Catalog;

namespace Tdn.Campaigns.Persistence;

internal sealed record PreparedGenerationCatalog<TCatalog>(
    CharacterCatalogEntry<TCatalog>[] Entries,
    Guid[] LocalContentIds) where TCatalog : ICatalogType;

public sealed class GenerationCatalog<TCatalog>(
    IBestiaryCatalogStore<TCatalog> choices,
    BestiaryGroupService<TCatalog> groups,
    CatalogService<TCatalog> catalog,
    CharacterCatalogService<TCatalog> characters)
    where TCatalog : ICatalogType
{
    public async Task<GenerationChoices> ReadAsync(int campaignId, Guid creatureId, CancellationToken ct)
    {
        var direct = await choices.ListAsync(campaignId, creatureId, ct);
        var groupsData = await groups.ReadForGenerationAsync(campaignId, creatureId, ct);
        return new GenerationChoices(
            direct.Select(choice => new GenerationChoice(
                choice.CatalogEntryId,
                TCatalog.HasQuantity ? choice.Quantity : null,
                choice.Chance)).ToArray(),
            groupsData.Data.Groups.Select(group => new GenerationGroup(
                group.Chance,
                group.Alternatives.Select(alternative => new GenerationAlternative(
                    alternative.CatalogEntryId,
                    TCatalog.HasQuantity ? alternative.Quantity : null,
                    alternative.Weight)).ToArray())).ToArray());
    }

    internal async Task<PreparedGenerationCatalog<TCatalog>> PrepareAsync(
        Subject? subject,
        int campaignId,
        Guid characterId,
        IReadOnlyList<GenerationSelection> selections,
        CancellationToken ct)
    {
        var definitions = new Dictionary<Guid, CatalogEntry<TCatalog>>();
        foreach (var id in selections.Select(selection => selection.DefinitionId).Distinct().OrderBy(id => id))
        {
            definitions.Add(id, await catalog.GetVisibleEntryForCharacterAddAsync(subject, campaignId, id, ct));
            await catalog.GetDefinitionContentForCharacterAsync(campaignId, id, ct);
        }

        var entries = new List<CharacterCatalogEntry<TCatalog>>();
        var stacks = new Dictionary<Guid, CharacterCatalogEntry<TCatalog>>();
        var localContentIds = new List<Guid>();
        foreach (var selection in selections)
        {
            var definition = definitions[selection.DefinitionId];
            var quantity = CharacterCatalogService<TCatalog>.ValidateQuantity(definition, selection.Quantity, true);
            if (CharacterCatalogService<TCatalog>.IsStackable(definition))
            {
                if (stacks.TryGetValue(definition.Id, out var existing))
                    existing.Quantity = CharacterCatalogService<TCatalog>.CombineQuantity(
                        definition, existing.Quantity!.Value, quantity!.Value);
                else
                {
                    var entry = NewEntry(campaignId, characterId, definition.Id, quantity);
                    stacks.Add(definition.Id, entry);
                    entries.Add(entry);
                }
            }
            else
            {
                var entry = NewEntry(campaignId, characterId, definition.Id, quantity);
                entries.Add(entry);
                localContentIds.Add(entry.Id);
            }
        }
        return new PreparedGenerationCatalog<TCatalog>(entries.ToArray(), localContentIds.ToArray());
    }

    internal Task CreateLocalContentAsync(int campaignId, Guid entryId, CancellationToken ct) =>
        characters.CreateGeneratedLocalContentAsync(campaignId, entryId, ct);

    private static CharacterCatalogEntry<TCatalog> NewEntry(
        int campaignId, Guid characterId, Guid definitionId, decimal? quantity) =>
        new()
        {
            Id = Guid.NewGuid(),
            CampaignId = campaignId,
            CharacterId = characterId,
            CatalogEntryId = definitionId,
            Quantity = quantity
        };
}
