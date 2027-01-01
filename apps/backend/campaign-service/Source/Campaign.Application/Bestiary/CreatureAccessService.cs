using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Bestiary;

public sealed class CreatureAccessService(ICampaignAccess campaigns, ICreatureStore creatures) : ICreatureAccess
{
    public async Task<BestiaryCreature> RequireAsync(Subject? subject, int campaignId, Guid creatureId, CancellationToken ct)
    {
        await NamedResourceRules.RequireAdminAsync(campaigns, subject, campaignId, ct);
        return await creatures.GetAsync(campaignId, creatureId, ct) ?? throw NotFound();
    }

    private static ApplicationFailureException NotFound() =>
        new(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");
}
