using Tdn.Campaigns.Access;
using Tdn.Campaigns.Common;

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

    Task DeleteWorldContentAsync(int campaignId, CancellationToken cancellationToken);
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

        var cleanupToken = CancellationToken.None;
        await BestEffort(() => cleanup.DeleteSettingsAsync(campaignId, cleanupToken));
        await BestEffort(() => cleanup.DeleteCalendarAsync(campaignId, cleanupToken));
        await BestEffort(() => cleanup.DeleteJournalDataAsync(deleted.JournalRecordIds, cleanupToken));
        await BestEffort(() => cleanup.DeleteRetainedContentAsync(campaignId, cleanupToken));
        await BestEffort(() => cleanup.DeleteWorldContentAsync(campaignId, cleanupToken));
    }

    private static void RequireAdministrator(CampaignAccess access)
    {
        if (!access.IsAdmin)
            throw new ApplicationFailureException(
                ApplicationFailureCategory.Forbidden,
                "forbidden",
                "The operation is not permitted.");
    }

    private static async Task BestEffort(Func<Task> action)
    {
        try
        {
            await action();
        }
        catch (Exception)
        {
        }
    }

    private static ApplicationFailureException NotFound() =>
        new(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");
}
