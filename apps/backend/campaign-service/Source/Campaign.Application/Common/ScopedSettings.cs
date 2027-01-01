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

    public async Task<T> ChangeAsync(
        Subject? subject,
        int campaignId,
        Func<T?> parse,
        Func<T, CancellationToken, Task<T>> save,
        CancellationToken cancellationToken)
    {
        await RequireWriteAsync(subject, campaignId, cancellationToken);
        var proposed = parse();
        return proposed is null
            ? await GetEffectiveAsync(campaignId, cancellationToken)
            : await save(proposed, cancellationToken);
    }

    public async Task RequireWriteAsync(
        Subject? subject,
        int campaignId,
        CancellationToken cancellationToken)
    {
        var currentAccess = await access.GetAccessAsync(subject, campaignId, cancellationToken);
        if (!currentAccess.CanManageAccess)
            throw new ApplicationFailureException(
                ApplicationFailureCategory.Forbidden,
                "forbidden",
                "The operation is not permitted.");
    }

    public async Task<T> GetEffectiveAsync(int campaignId, CancellationToken cancellationToken) =>
        await read(campaignId, cancellationToken) ?? defaults();
}
