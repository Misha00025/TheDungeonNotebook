using Tdn.Campaigns.Access;
using Tdn.Campaigns.Common;

namespace Tdn.Campaigns.Campaigns;

public sealed record CampaignAccess(Subject Subject, bool IsAdmin)
{
    public bool CanWrite => IsAdmin;
    public bool CanManageAccess => IsAdmin;
}

public interface ICampaignAccess
{
    Task<CampaignAccess> GetAccessAsync(
        Subject? subject,
        int campaignId,
        CancellationToken cancellationToken);
}

public sealed class CampaignAccessService(ICampaignStore store) : ICampaignAccess
{
    public async Task<CampaignAccess> GetAccessAsync(
        Subject? subject,
        int campaignId,
        CancellationToken cancellationToken)
    {
        var validSubject = CampaignAccessRules.RequireSubject(subject);
        var snapshot = await store.GetAccessSnapshotAsync(
            campaignId,
            validSubject.Type == SubjectType.User ? validSubject.Id : null,
            cancellationToken);
        return CampaignAccessRules.Resolve(validSubject, campaignId, snapshot);
    }
}

internal static class CampaignAccessRules
{
    public static Subject RequireSubject(Subject? subject)
    {
        if (subject is null)
            throw new ApplicationFailureException(
                ApplicationFailureCategory.Unauthenticated,
                "authentication_required",
                "A verified subject is required.");
        if (subject.Type is not (SubjectType.User or SubjectType.Group or SubjectType.Admin))
            throw new ApplicationFailureException(
                ApplicationFailureCategory.Forbidden,
                "forbidden",
                "The operation is not permitted.");
        return subject;
    }

    public static CampaignAccess Resolve(
        Subject subject,
        int campaignId,
        CampaignAccessSnapshot? snapshot)
    {
        if (subject.CampaignId is int scopedCampaignId && scopedCampaignId != campaignId)
            throw NotFound();
        if (snapshot is null)
            throw NotFound();

        return subject.Type switch
        {
            SubjectType.Admin => new CampaignAccess(subject, true),
            SubjectType.Group when subject.Id == campaignId => new CampaignAccess(subject, true),
            SubjectType.Group => throw NotFound(),
            SubjectType.User when snapshot.IsAdmin is bool isAdmin => new CampaignAccess(subject, isAdmin),
            SubjectType.User => throw NotFound(),
            _ => throw new ApplicationFailureException(
                ApplicationFailureCategory.Forbidden,
                "forbidden",
                "The operation is not permitted.")
        };
    }

    private static ApplicationFailureException NotFound() =>
        new(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");
}
