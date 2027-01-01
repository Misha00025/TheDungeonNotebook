using System.Text.Json;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Views;

public sealed record ResolvedPresentation(string ContextKey, ViewFull View, JsonElement? ContextParams);

public sealed class PresentationApplicationService(
    ICampaignDefinitionReadAccess readAccess,
    ICampaignAccess campaigns,
    ICampaignDefinitionStore definitions,
    IPresentationSettingsStore store,
    ViewApplicationService views)
{
    private readonly ScopedSettings<PresentationSettings> scopedSettings = new(
        campaigns,
        store.GetPresentationAsync,
        () => PresentationSettings.Empty);

    public async Task<PresentationSettings> GetAsync(Subject? subject, int campaignId, CancellationToken ct)
    {
        await readAccess.EnsureReadAsync(subject, campaignId, ct);
        return await scopedSettings.GetEffectiveAsync(campaignId, ct);
    }

    public async Task<ResolvedPresentation> ResolveAsync(
        Subject? subject, int campaignId, string? contextKey, CancellationToken ct)
    {
        await readAccess.EnsureReadAsync(subject, campaignId, ct);
        if (string.IsNullOrEmpty(contextKey))
            throw Invalid("invalid_context_key", "contextKey must be a non-empty string.");
        var settings = await scopedSettings.GetEffectiveAsync(campaignId, ct);
        if (!settings.Defaults.TryGetValue(contextKey, out var viewId))
            throw new ApplicationFailureException(
                ApplicationFailureCategory.NotFound, "view_not_configured", "No view is configured for this context.");
        var view = await views.LoadAsync(campaignId, viewId, ct);
        var parameters = settings.ContextParams.TryGetValue(contextKey, out var value)
            ? value.Clone()
            : (JsonElement?)null;
        return new ResolvedPresentation(contextKey, view, parameters);
    }

    public Task<PresentationSettings> PutAsync(
        Subject? subject, int campaignId, PresentationSettings settings, CancellationToken ct)
    {
        return ChangeAsync(subject, campaignId, (tx, lockCt) =>
        {
            var validated = Validate(settings);
            var proposed = new PresentationSettings(
                new Dictionary<string, Guid>(validated.Defaults, StringComparer.Ordinal),
                validated.ContextParams.ToDictionary(x => x.Key, x => x.Value.Clone(), StringComparer.Ordinal));
            return SaveAsync(tx, campaignId, proposed, lockCt);
        }, ct);
    }

    public Task<PresentationSettings> PatchAsync(
        Subject? subject, int campaignId, PresentationPatch patch, CancellationToken ct) =>
        ChangeAsync(subject, campaignId, async (tx, lockCt) =>
        {
            if (HasInvalidContextKeys(patch.Defaults.Keys, patch.ContextParams.Keys))
                throw Invalid("invalid_context_key", "Context keys must be non-empty strings.");
            var current = await scopedSettings.GetEffectiveAsync(campaignId, lockCt);
            if (patch.Defaults.Count == 0 && patch.ContextParams.Count == 0)
                return current;
            return await SaveAsync(tx, campaignId, Validate(current.Merge(patch)), lockCt);
        }, ct);

    private Task<PresentationSettings> ChangeAsync(
        Subject? subject,
        int campaignId,
        Func<ICampaignDefinitionTransaction, CancellationToken, Task<PresentationSettings>> operation,
        CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        return definitions.WithCampaignGuardAsync(campaignId, true, async (tx, lockCt) =>
        {
            await scopedSettings.RequireWriteAsync(subject, campaignId, lockCt);
            return await operation(tx, lockCt);
        }, ct);
    }

    private static PresentationSettings Validate(PresentationSettings? settings)
    {
        if (settings is null || settings.Defaults is null || settings.ContextParams is null)
            throw NamedResourceRules.Invalid("defaults and contextParams are required.");
        if (!ViewDataRules.IsValid(settings))
        {
            if (HasInvalidContextKeys(settings.Defaults.Keys, settings.ContextParams.Keys))
                throw Invalid("invalid_context_key", "Context keys must be non-empty strings.");
            if (settings.Defaults.Values.Any(x => x == Guid.Empty))
                throw Invalid("invalid_view", "Each default must reference a non-empty view ID.");
            throw NamedResourceRules.Invalid("Presentation settings contain an invalid JSON value.");
        }
        return settings;
    }

    private static bool HasInvalidContextKeys(
        IEnumerable<string> defaults,
        IEnumerable<string> contextParams) =>
        defaults.Any(string.IsNullOrEmpty) ||
        contextParams.Any(string.IsNullOrEmpty);

    private async Task<PresentationSettings> SaveAsync(
        ICampaignDefinitionTransaction tx,
        int campaignId,
        PresentationSettings proposed,
        CancellationToken ct)
    {
        if (!await tx.AreViewsOwnedAsync(campaignId, proposed.Defaults.Values.ToArray(), ct))
            throw Invalid("invalid_view", "Each default must reference a view in this campaign.");
        await store.SetPresentationAsync(campaignId, proposed, ct);
        return proposed;
    }

    private static ApplicationFailureException Invalid(string code, string message) =>
        new(ApplicationFailureCategory.InvalidInput, code, message);
}
