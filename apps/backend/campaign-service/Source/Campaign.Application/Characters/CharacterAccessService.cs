using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Characters;

public sealed class CharacterAccessService(ICampaignAccess campaigns, ICharacterStore characters) : ICharacterAccess
{
    public async Task<CharacterAccess> RequireAsync(Subject? subject, int campaignId, Guid characterId, bool write, CancellationToken ct)
    {
        var campaign = await campaigns.GetAccessAsync(subject, campaignId, ct);
        var metadata = await characters.GetAsync(campaignId, characterId, ct) ?? throw NotFound();
        var assignment = campaign.IsAdmin ? null : await characters.GetAssignmentAsync(campaignId, characterId, campaign.Subject.Id, ct);
        var decision = CharacterAccessRules.Resolve(campaign.IsAdmin, true, assignment?.CanWrite);
        if (!decision.CanRead || write && !decision.CanWrite)
            throw new ApplicationFailureException(ApplicationFailureCategory.Forbidden, "forbidden", "The operation is not permitted.");
        return new CharacterAccess(metadata, decision.CanWrite, campaign.IsAdmin);
    }

    private static ApplicationFailureException NotFound() =>
        new(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");
}
