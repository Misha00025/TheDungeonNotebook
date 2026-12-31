using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;

namespace Tdn.Campaigns.Common;

internal sealed class ScopedSettings<T>(
    ICampaignAccess access,
    Func<int, CancellationToken, Task<T?>> read,
    Func<T> defaults)
    where T : class
{
    public async Task<T> GetAsync(
        Subject? subject,
        int campaignId,
        CancellationToken cancellationToken)
    {
        await access.GetAccessAsync(subject, campaignId, cancellationToken);
        return await GetEffectiveAsync(campaignId, cancellationToken);
    }

    public async Task<T> GetEffectiveAsync(int campaignId, CancellationToken cancellationToken) =>
        await read(campaignId, cancellationToken) ?? defaults();
}
