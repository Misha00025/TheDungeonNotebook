using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Catalog;

internal static class CatalogConfigurationContent
{
    public static async Task<ContentEnvelope<T>> ReadOrEmptyAsync<T>(IContentStore content, string collection, int campaignId, Guid resourceId, T empty, CancellationToken ct) =>
        await content.GetAsync<T>(collection, campaignId, resourceId, ct)
        ?? new ContentEnvelope<T>(campaignId, resourceId, 0, empty);

    public static async Task<ContentEnvelope<T>?> ReplaceAsync<T>(IContentStore content, string collection, int campaignId, Guid resourceId, long expectedRevision, T data, CancellationToken ct)
    {
        if (expectedRevision != 0)
            return await content.ReplaceAsync(collection, campaignId, resourceId, expectedRevision, data, ct);
        try { return await content.CreateAsync(collection, campaignId, resourceId, data, ct); }
        catch (ContentAlreadyPreparedException) { return null; }
    }
}
