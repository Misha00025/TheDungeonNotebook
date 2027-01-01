using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Views;

public sealed record ViewFull(ViewMetadata Metadata, ViewData Data);

public sealed class ViewApplicationService(
    ICampaignDefinitionReadAccess readAccess,
    ICampaignAccess campaignAccess,
    ICampaignDefinitionStore definitions,
    IViewDataStore viewData,
    IPresentationSettingsStore presentationStore)
{
    public async Task<NamedListPage<ViewMetadata>> ListAsync(
        Subject? subject, int campaignId, NamedListQuery query, CancellationToken ct)
    {
        await readAccess.EnsureReadAsync(subject, campaignId, ct);
        return await definitions.ListViewMetadataAsync(campaignId, NamedListSelection.Normalize(query), ct);
    }

    public async Task<ViewFull> GetAsync(Subject? subject, int campaignId, Guid id, CancellationToken ct)
    {
        await readAccess.EnsureReadAsync(subject, campaignId, ct);
        return await LoadAsync(campaignId, id, ct);
    }

    public Task<ViewFull> CreateAsync(Subject? subject, int campaignId, string? name, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        return WriteAsync(subject, campaignId, null, false, (tx, _) =>
        {
            NamedResourceRules.RequireName(name);
            var metadata = new ViewMetadata { Id = id, CampaignId = campaignId, Name = name! };
            tx.AddView(metadata);
            return Task.FromResult(new ViewFull(metadata, ViewData.Empty));
        }, ct);
    }

    public Task<ViewMetadata> PutMetadataAsync(
        Subject? subject, int campaignId, Guid id, string? name, CancellationToken ct) =>
        ChangeMetadataAsync(subject, campaignId, id, name, true, ct);

    public Task<ViewMetadata> PatchMetadataAsync(
        Subject? subject, int campaignId, Guid id, string? name, CancellationToken ct) =>
        ChangeMetadataAsync(subject, campaignId, id, name, false, ct);

    public Task<ViewData> PutDataAsync(
        Subject? subject, int campaignId, Guid id, ViewData data, CancellationToken ct) =>
        ChangeDataAsync(subject, campaignId, id, data, true, ct);

    public Task<ViewData> PatchDataAsync(
        Subject? subject, int campaignId, Guid id, ViewData? data, CancellationToken ct) =>
        ChangeDataAsync(subject, campaignId, id, data, false, ct);

    private Task<ViewMetadata> ChangeMetadataAsync(
        Subject? subject, int campaignId, Guid id, string? name, bool required, CancellationToken ct) =>
        WriteAsync(subject, campaignId, id, false, async (tx, lockCt) =>
        {
            if (name is null && !required)
                return await tx.GetViewMetadataAsync(campaignId, id, lockCt) ?? throw NotFound();
            NamedResourceRules.RequireName(name);
            var metadata = await tx.GetViewMetadataAsync(campaignId, id, lockCt) ?? throw NotFound();
            metadata.Name = name!;
            return metadata;
        }, ct);

    private Task<ViewData> ChangeDataAsync(
        Subject? subject, int campaignId, Guid id, ViewData? data, bool required, CancellationToken ct) =>
        WriteAsync(subject, campaignId, id, false, async (tx, lockCt) =>
        {
            if (data is null && !required)
                return await viewData.GetViewAsync(id, lockCt);
            if (data is null || !ViewDataRules.IsValid(data.Roots))
                throw new ApplicationFailureException(ApplicationFailureCategory.InvalidInput, "invalid_view", "The layout tree is invalid.");
            await viewData.SetViewAsync(id, data, lockCt);
            return data;
        }, ct);

    public async Task DeleteAsync(Subject? subject, int campaignId, Guid id, CancellationToken ct)
    {
        await WriteAsync(subject, campaignId, id, true, async (tx, lockCt) =>
        {
            var settings = await presentationStore.GetPresentationAsync(campaignId, lockCt);
            if (settings?.Defaults.Values.Contains(id) == true)
                throw new ApplicationFailureException(
                    ApplicationFailureCategory.Conflict, "view_in_use", "The view is selected by presentation defaults.");
            var metadata = await tx.GetViewMetadataAsync(campaignId, id, lockCt) ?? throw NotFound();
            tx.RemoveView(metadata);
            return true;
        }, ct);
        await PostCommitCleanup.TryAsync(token => viewData.DeleteViewAsync(id, token));
    }

    internal async Task<ViewFull> LoadAsync(int campaignId, Guid id, CancellationToken ct)
    {
        var metadata = await definitions.GetViewMetadataAsync(campaignId, id, ct) ?? throw NotFound();
        return new ViewFull(metadata, await viewData.GetViewAsync(id, ct));
    }

    private Task<TResult> WriteAsync<TResult>(
        Subject? subject,
        int campaignId,
        Guid? id,
        bool exclusive,
        Func<ICampaignDefinitionTransaction, CancellationToken, Task<TResult>> operation,
        CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        return definitions.WithCampaignGuardAsync(campaignId, exclusive, async (tx, lockCt) =>
        {
            await NamedResourceRules.RequireAdminAsync(campaignAccess, subject, campaignId, lockCt);
            if (id is { } viewId && !await tx.LockViewAsync(campaignId, viewId, lockCt))
                throw NotFound();
            return await operation(tx, lockCt);
        }, ct);
    }

    private static ApplicationFailureException NotFound() =>
        new(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");
}
