using Tdn.Campaigns.Access;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Catalog;

namespace Tdn.Campaigns.Persistence;

public sealed class EfBestiaryGenerationInventory(
    CampaignDbContext db,
    GenerationCatalog<ItemCatalog> items,
    GenerationCatalog<SkillCatalog> skills) : IGenerationInventory
{
    public async Task<(GenerationChoices Items, GenerationChoices Skills)> ReadChoicesAsync(
        int campaignId, Guid creatureId, CancellationToken ct) =>
        (await items.ReadAsync(campaignId, creatureId, ct),
         await skills.ReadAsync(campaignId, creatureId, ct));

    public async Task<GenerationInventoryContent> PrepareAndRegisterAsync(
        Subject? subject,
        int campaignId,
        Guid characterId,
        IReadOnlyList<GenerationSelection> itemSelections,
        IReadOnlyList<GenerationSelection> skillSelections,
        CancellationToken ct)
    {
        foreach (var id in itemSelections.Select(selection => selection.DefinitionId).Distinct().OrderBy(id => id))
            await EfCatalogRecordOperations.LockAsync(db, ItemCatalog.DefinitionsTable, "Id", campaignId, id, ct);
        foreach (var id in skillSelections.Select(selection => selection.DefinitionId).Distinct().OrderBy(id => id))
            await EfCatalogRecordOperations.LockAsync(db, SkillCatalog.DefinitionsTable, "Id", campaignId, id, ct);

        var preparedItems = await items.PrepareAsync(subject, campaignId, characterId, itemSelections, ct);
        var preparedSkills = await skills.PrepareAsync(subject, campaignId, characterId, skillSelections, ct);
        db.CharacterItems.AddRange(preparedItems.Entries);
        db.CharacterSkills.AddRange(preparedSkills.Entries);
        return new GenerationInventoryContent(preparedItems.LocalContentIds, preparedSkills.LocalContentIds);
    }

    public Task CreateItemLocalContentAsync(int campaignId, Guid entryId, CancellationToken ct) =>
        items.CreateLocalContentAsync(campaignId, entryId, ct);

    public Task CreateSkillLocalContentAsync(int campaignId, Guid entryId, CancellationToken ct) =>
        skills.CreateLocalContentAsync(campaignId, entryId, ct);
}
