using Tdn.Campaigns.Access;

namespace Tdn.Campaigns.Campaigns;

public sealed record CampaignMembership(int UserId, bool IsAdmin);

public sealed record MembershipTarget(int UserId, bool IsAdmin);

public sealed record MembershipChangeContext(
    CampaignAccessSnapshot? Caller,
    MembershipTarget? Target,
    int AdministratorCount);

public sealed record MembershipMutationResult(CampaignMembership? Member, bool Created);

public interface ICampaignMembershipStore
{
    Task<IReadOnlyList<CampaignMembership>> ListAsync(
        int campaignId,
        CancellationToken cancellationToken);

    Task<MembershipMutationResult> ChangeAsync(
        Subject subject,
        int campaignId,
        int userId,
        bool? isAdmin,
        Action<MembershipChangeContext> authorizeAndValidate,
        CancellationToken cancellationToken);
}
