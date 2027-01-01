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
        NamedResourceRules.RequireSubject(subject);
        return definitions.WithCampaignGuardAsync(campaignId, true, async (tx, lockCt) =>
            await scopedSettings.ChangeAsync(
                subject,
                campaignId,
                () =>
                {
                    if (settings is null)
                        throw NamedResourceRules.Invalid("defaults and contextParams are required.");
                    if (!ViewDataRules.IsValid(settings))
                    {
                        if (settings.Defaults is null || settings.ContextParams is null)
                            throw NamedResourceRules.Invalid("defaults and contextParams are required.");
                        if (settings.Defaults.Keys.Any(string.IsNullOrEmpty) ||
                            settings.ContextParams.Keys.Any(string.IsNullOrEmpty))
                            throw Invalid("invalid_context_key", "Context keys must be non-empty strings.");
                        if (settings.Defaults.Values.Any(x => x == Guid.Empty))
                            throw Invalid("invalid_view", "Each default must reference a non-empty view ID.");
                        throw NamedResourceRules.Invalid("Presentation settings contain an invalid JSON value.");
                    }

                    return new PresentationSettings(
                        new Dictionary<string, Guid>(settings.Defaults, StringComparer.Ordinal),
                        settings.ContextParams.ToDictionary(x => x.Key, x => x.Value.Clone(), StringComparer.Ordinal));
                },
                async (proposed, saveCt) =>
                {
                    if (!await tx.AreViewsOwnedAsync(campaignId, proposed.Defaults.Values.ToArray(), saveCt))
                        throw Invalid("invalid_view", "Each default must reference a view in this campaign.");
                    await store.SetPresentationAsync(campaignId, proposed, saveCt);
                    return proposed;
                },
                lockCt), ct);
    }

    private static ApplicationFailureException Invalid(string code, string message) =>
        new(ApplicationFailureCategory.InvalidInput, code, message);
}
