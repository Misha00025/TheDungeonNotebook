namespace Tdn.Campaigns.Sheets;

public sealed record ContentEnvelope<T>(int CampaignId, Guid ResourceId, long ContentRevision, T Data);

public interface IContentStore
{
    Task<ContentEnvelope<T>?> GetAsync<T>(string collection, int campaignId, Guid resourceId, CancellationToken cancellationToken);
    Task<IReadOnlyList<ContentEnvelope<T>>> GetManyAsync<T>(
        string collection, int campaignId, IReadOnlyCollection<Guid> resourceIds, CancellationToken cancellationToken);
    Task<IReadOnlyList<ContentEnvelope<T>>> ListAsync<T>(string collection, int campaignId, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<ContentEnvelope<T>>>([]);
    Task<ContentEnvelope<T>> CreateAsync<T>(string collection, int campaignId, Guid resourceId, T data, CancellationToken cancellationToken);
    Task<ContentEnvelope<T>?> ReplaceAsync<T>(string collection, int campaignId, Guid resourceId, long expectedRevision, T data, CancellationToken cancellationToken);
    Task<bool> DeleteAsync(string collection, int campaignId, Guid resourceId, long expectedRevision, CancellationToken cancellationToken);
    Task DeleteCampaignAsync(int campaignId, CancellationToken cancellationToken);
}

public sealed class ContentAlreadyPreparedException : Exception
{
}

public sealed class ContentStoreException(bool writeOutcomeUnknown) : Exception("The content store operation could not be confirmed.")
{
    public bool WriteOutcomeUnknown { get; } = writeOutcomeUnknown;
}

public sealed class DuplicateResourceException : Exception
{
}
