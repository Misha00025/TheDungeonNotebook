using Tdn.Campaigns.Access;
using Tdn.Campaigns.Common;

namespace Tdn.Campaigns.Campaigns;

public sealed class CampaignMembershipApplicationService(
    ICampaignAccess campaignAccess,
    ICampaignMembershipStore store)
{
    public async Task<IReadOnlyList<CampaignMembership>> ListAsync(
        Subject? subject,
        int campaignId,
        CancellationToken cancellationToken)
    {
        var access = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        RequireManageAccess(access);
        return await store.ListAsync(campaignId, cancellationToken);
    }

    public async Task<MembershipMutationResult> PutAsync(
        Subject? subject,
        int campaignId,
        int userId,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        var current = CampaignAccessRules.RequireSubject(subject);
        var isAdmin = ReadIsAdmin(fields);
        return await store.ChangeAsync(
            current,
            campaignId,
            userId,
            isAdmin,
            context =>
            {
                var access = ResolveAccess(current, campaignId, context.Caller);
                RequireManageAccess(access);
                if (context.Target is { } target &&
                    CampaignMember.WouldRemoveLastAdministrator(
                        true,
                        target.IsAdmin,
                        isAdmin,
                        context.AdministratorCount))
                    throw LastAdministrator();
            },
            cancellationToken);
    }

    public async Task DeleteAsync(
        Subject? subject,
        int campaignId,
        int userId,
        CancellationToken cancellationToken)
    {
        var current = CampaignAccessRules.RequireSubject(subject);
        await store.ChangeAsync(
            current,
            campaignId,
            userId,
            null,
            context =>
            {
                var access = ResolveAccess(current, campaignId, context.Caller);
                RequireManageAccess(access);
                var target = context.Target ?? throw NotFound();
                if (CampaignMember.WouldRemoveLastAdministrator(
                    true,
                    target.IsAdmin,
                    remainsAdmin: false,
                    context.AdministratorCount))
                    throw LastAdministrator();
            },
            cancellationToken);
    }

    private static bool ReadIsAdmin(WritableFields fields)
    {
        foreach (var field in fields.Values.Keys)
            if (field != "isAdmin")
                throw Failure(ApplicationFailureCategory.InvalidInput, "non_writable_field", $"The field '{field}' is not writable.");

        if (!fields.Values.TryGetValue("isAdmin", out var value) ||
            value.Kind != WritableFieldValueKind.Boolean ||
            value.BooleanValue is not bool isAdmin)
            throw Failure(ApplicationFailureCategory.InvalidInput, "invalid_member", "isAdmin must be a boolean.");
        return isAdmin;
    }

    private static CampaignAccess ResolveAccess(
        Subject subject,
        int campaignId,
        CampaignAccessSnapshot? snapshot) =>
        CampaignAccessRules.Resolve(subject, campaignId, snapshot);

    private static void RequireManageAccess(CampaignAccess access)
    {
        if (!access.CanManageAccess)
            throw Failure(ApplicationFailureCategory.Forbidden, "forbidden", "The operation is not permitted.");
    }

    private static ApplicationFailureException NotFound() =>
        Failure(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");

    private static ApplicationFailureException LastAdministrator() =>
        Failure(ApplicationFailureCategory.Conflict, "last_campaign_admin", "A campaign must retain at least one administrator member.");

    private static ApplicationFailureException Failure(
        ApplicationFailureCategory category,
        string code,
        string message) => new(category, code, message);
}
