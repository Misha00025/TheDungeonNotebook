namespace Tdn.Campaigns.Campaigns;

public sealed record CampaignAccessSnapshot(CampaignMetadata Campaign, bool? IsAdmin);

public interface ICampaignStore
{
    Task<CampaignAccessSnapshot?> GetAccessSnapshotAsync(
        int campaignId,
        int? userId,
        CancellationToken cancellationToken);

    Task<CampaignListResult> ListAsync(
        CampaignListFilter filter,
        CancellationToken cancellationToken);

    Task<CampaignMetadata> CreateAsync(
        string name,
        int? administratorUserId,
        CancellationToken cancellationToken);

    Task<CampaignMetadata?> RenameAsync(
        int campaignId,
        string name,
        CancellationToken cancellationToken);
}

public sealed class CampaignStoreException(bool writeOutcomeUnknown) : Exception
{
    public bool WriteOutcomeUnknown { get; } = writeOutcomeUnknown;
}
