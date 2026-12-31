using Tdn.Campaigns.Access;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Materials;

namespace Tdn.Campaigns.Campaigns;

public sealed record CampaignDeletionResult(IReadOnlyList<Guid> JournalRecordIds);

public interface ICampaignDeletionStore
{
    Task<CampaignDeletionResult?> DeleteAsync(
        int campaignId,
        int? callerUserId,
        Func<CampaignAccessSnapshot?, CancellationToken, Task> authorize,
        CancellationToken cancellationToken);
}

public interface ICampaignDeletionCleanup
{
    Task DeleteSettingsAsync(int campaignId, CancellationToken cancellationToken);

    Task DeleteCalendarAsync(int campaignId, CancellationToken cancellationToken);

    Task DeleteJournalDataAsync(
        IReadOnlyCollection<Guid> recordIds,
        CancellationToken cancellationToken);

    Task DeleteRetainedContentAsync(int campaignId, CancellationToken cancellationToken);

    Task DeleteMaterialSettingsAsync(MaterialArea area, int campaignId, CancellationToken cancellationToken);

    Task DeleteMaterialContentAsync(int campaignId, CancellationToken cancellationToken);
}

public sealed class CampaignDeletionApplicationService(
    ICampaignAccess campaignAccess,
    ICampaignDeletionStore store,
    ICampaignDeletionCleanup cleanup)
{
    public async Task DeleteAsync(
        Subject? subject,
        int campaignId,
        CancellationToken cancellationToken)
    {
        var access = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        RequireAdministrator(access);

        var deleted = await store.DeleteAsync(
            campaignId,
            access.Subject.Type == SubjectType.User ? access.Subject.Id : null,
            (snapshot, _) =>
            {
                var currentAccess = CampaignAccessRules.Resolve(access.Subject, campaignId, snapshot);
                RequireAdministrator(currentAccess);
                return Task.CompletedTask;
            },
            cancellationToken) ?? throw NotFound();

        await PostCommitCleanup.TryAsync(ct => cleanup.DeleteSettingsAsync(campaignId, ct));
        await PostCommitCleanup.TryAsync(ct => cleanup.DeleteCalendarAsync(campaignId, ct));
        await PostCommitCleanup.TryAsync(ct => cleanup.DeleteJournalDataAsync(deleted.JournalRecordIds, ct));
        await PostCommitCleanup.TryAsync(ct => cleanup.DeleteRetainedContentAsync(campaignId, ct));
        await PostCommitCleanup.TryAsync(ct =>
            cleanup.DeleteMaterialSettingsAsync(MaterialArea.World, campaignId, ct));
        await PostCommitCleanup.TryAsync(ct =>
            cleanup.DeleteMaterialSettingsAsync(MaterialArea.System, campaignId, ct));
        await PostCommitCleanup.TryAsync(ct => cleanup.DeleteMaterialContentAsync(campaignId, ct));
    }

    private static void RequireAdministrator(CampaignAccess access)
    {
        if (!access.IsAdmin)
            throw new ApplicationFailureException(
                ApplicationFailureCategory.Forbidden,
                "forbidden",
                "The operation is not permitted.");
    }

    private static ApplicationFailureException NotFound() =>
        new(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");
}
