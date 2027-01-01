using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Catalog;

namespace Tdn.Campaigns.Persistence;

public sealed class MongoCreatureGroupCleanup(MongoContentStore content) : ICreatureGroupCleanup
{
    public Task DeleteItemGroupsAsync(int campaignId, Guid creatureId, CancellationToken ct) =>
        content.DeleteManyAsync(BestiaryGroupService<ItemCatalog>.Collection, campaignId, [creatureId], ct);

    public Task DeleteSkillGroupsAsync(int campaignId, Guid creatureId, CancellationToken ct) =>
        content.DeleteManyAsync(BestiaryGroupService<SkillCatalog>.Collection, campaignId, [creatureId], ct);
}
