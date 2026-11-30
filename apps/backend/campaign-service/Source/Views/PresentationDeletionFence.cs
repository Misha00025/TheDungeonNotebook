using System.Text.Json;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Views;

public sealed class PresentationDeletionFence(IContentStore content)
{
    private const string Collection = "campaignPresentationConfigs";
    private static readonly Guid ResourceId = Guid.Empty;

    public async Task<bool> IsReservedAsync(int campaignId, Guid viewId, CancellationToken cancellationToken)
    {
        var current = await content.GetAsync<PresentationConfig>(Collection, campaignId, ResourceId, cancellationToken);
        return current?.Data.DeletingViewIds?.Contains(viewId) == true;
    }

    public async Task<bool> ReserveAsync(int campaignId, Guid viewId, CancellationToken cancellationToken)
    {
        for (;;)
        {
            var current = await content.GetAsync<PresentationConfig>(Collection, campaignId, ResourceId, cancellationToken);
            var data = current?.Data ?? Empty();
            if (data.Defaults.Values.Any(value => Guid.TryParse(value, out var id) && id == viewId))
                return false;
            var ids = (data.DeletingViewIds ?? []).ToHashSet();
            if (ids.Contains(viewId))
                return true;
            ids.Add(viewId);
            var next = data with { DeletingViewIds = ids.ToArray() };
            if (current is null)
            {
                try
                {
                    await content.CreateAsync(Collection, campaignId, ResourceId, next, cancellationToken);
                    return true;
                }
                catch (ContentAlreadyPreparedException) { continue; }
            }
            if (await content.ReplaceAsync(Collection, campaignId, ResourceId, current.ContentRevision, next, cancellationToken) is not null)
                return true;
        }
    }

    public async Task ReleaseAsync(int campaignId, Guid viewId, CancellationToken cancellationToken)
    {
        for (;;)
        {
            var current = await content.GetAsync<PresentationConfig>(Collection, campaignId, ResourceId, cancellationToken);
            if (current is null || current.Data.DeletingViewIds?.Contains(viewId) != true)
                return;
            var next = current.Data with { DeletingViewIds = current.Data.DeletingViewIds.Where(id => id != viewId).ToArray() };
            if (await content.ReplaceAsync(Collection, campaignId, ResourceId, current.ContentRevision, next, cancellationToken) is not null)
                return;
        }
    }

    private static PresentationConfig Empty() =>
        new(new Dictionary<string, string>(StringComparer.Ordinal), new Dictionary<string, JsonElement>(StringComparer.Ordinal), []);
}
