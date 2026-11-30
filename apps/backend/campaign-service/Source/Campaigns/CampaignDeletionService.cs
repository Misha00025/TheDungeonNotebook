using System.Data.Common;
using System.Security;
using Microsoft.EntityFrameworkCore;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.WorldContent;

namespace Tdn.Campaigns.Campaigns;

public sealed class CampaignDeletionService(
    CampaignService campaigns,
    ICampaignStore store,
    IContentStore content,
    WorldMaterialService worldMaterials)
{
    public async Task DeleteAsync(Subject? subject, int campaignId, long expectedRevision, CancellationToken ct)
    {
        if (expectedRevision < 1)
            throw new DomainException(400, "invalid_revision", "expectedRevision must be at least 1.");
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        if (!access.IsAdmin)
            throw new DomainException(403, "forbidden", "The operation is not permitted.");

        CampaignDeletionResult result;
        try
        {
            result = await store.DeleteCampaignAsync(campaignId, expectedRevision, async () =>
            {
                await content.DeleteCampaignAsync(campaignId, ct);
                await worldMaterials.DeleteCampaignBodiesAsync(campaignId, ct);
            }, ct);
        }
        catch (OperationCanceledException) { throw; }
        catch (ContentStoreException exception) when (exception.WriteOutcomeUnknown)
        {
            throw DeletionOutcomeUnknown(campaignId);
        }
        catch (CampaignStoreException exception) when (exception.WriteOutcomeUnknown)
        {
            throw DeletionOutcomeUnknown(campaignId);
        }
        catch (Exception exception) when (exception is DbException or DbUpdateException or IOException or UnauthorizedAccessException or SecurityException)
        {
            throw DeletionOutcomeUnknown(campaignId);
        }

        switch (result)
        {
            case CampaignDeletionResult.Deleted:
                return;
            case CampaignDeletionResult.NotFound:
                throw new DomainException(404, "not_found", "The requested resource was not found.", campaignId);
            case CampaignDeletionResult.RevisionConflict:
                throw new DomainException(409, "revision_conflict", "The campaign revision no longer matches.", campaignId);
            default:
                throw new InvalidOperationException("Unknown campaign deletion result.");
        }
    }

    private static DomainException DeletionOutcomeUnknown(int campaignId) =>
        new(503, "deletion_outcome_unknown", "The campaign deletion outcome could not be confirmed.", campaignId);
}
