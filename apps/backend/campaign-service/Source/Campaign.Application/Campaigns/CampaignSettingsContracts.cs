using Tdn.Campaigns.Access;
using Tdn.Campaigns.Common;

namespace Tdn.Campaigns.Campaigns;

public interface ICampaignSettingsStore
{
    Task<CampaignSettings?> GetAsync(int campaignId, CancellationToken cancellationToken);

    Task SetMembersCanReadDefinitionsAsync(
        int campaignId,
        bool value,
        CancellationToken cancellationToken);
}

public interface ICampaignDefinitionReadAccess
{
    Task EnsureReadAsync(Subject? subject, int campaignId, CancellationToken cancellationToken);
}

public sealed class CampaignSettingsStoreException(
    bool unavailable,
    bool writeOutcomeUnknown = false) : Exception
{
    public bool Unavailable { get; } = unavailable;
    public bool WriteOutcomeUnknown { get; } = writeOutcomeUnknown;
}

public sealed class CampaignSettingsApplicationService(
    ICampaignAccess campaignAccess,
    ICampaignSettingsStore store,
    bool defaultMembersCanReadDefinitions) : ICampaignDefinitionReadAccess
{
    public async Task<CampaignSettings> GetAsync(
        Subject? subject,
        int campaignId,
        CancellationToken cancellationToken)
    {
        await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        return await GetEffectiveAsync(campaignId, cancellationToken);
    }

    public async Task<CampaignSettings> PutAsync(
        Subject? subject,
        int campaignId,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        await RequireManageAccessAsync(subject, campaignId, cancellationToken);
        var value = ReadCompleteValue(fields);
        await store.SetMembersCanReadDefinitionsAsync(campaignId, value, cancellationToken);
        return Settings(value);
    }

    public async Task<CampaignSettings> PatchAsync(
        Subject? subject,
        int campaignId,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        await RequireManageAccessAsync(subject, campaignId, cancellationToken);
        var value = ReadPatchValue(fields);
        if (value is bool setting)
            await store.SetMembersCanReadDefinitionsAsync(campaignId, setting, cancellationToken);
        return await GetEffectiveAsync(campaignId, cancellationToken);
    }

    public async Task EnsureReadAsync(
        Subject? subject,
        int campaignId,
        CancellationToken cancellationToken)
    {
        var access = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        if (access.IsAdmin)
            return;
        var settings = await store.GetAsync(campaignId, cancellationToken);
        if (!(settings?.Access.MembersCanReadDefinitions ?? defaultMembersCanReadDefinitions))
            throw Failure(ApplicationFailureCategory.Forbidden, "forbidden", "The operation is not permitted.");
    }

    private async Task RequireManageAccessAsync(
        Subject? subject,
        int campaignId,
        CancellationToken cancellationToken)
    {
        var access = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        if (!access.CanManageAccess)
            throw Failure(ApplicationFailureCategory.Forbidden, "forbidden", "The operation is not permitted.");
    }

    private async Task<CampaignSettings> GetEffectiveAsync(int campaignId, CancellationToken cancellationToken) =>
        await store.GetAsync(campaignId, cancellationToken) ??
        Settings(defaultMembersCanReadDefinitions);

    private static bool ReadCompleteValue(WritableFields fields)
    {
        var access = ReadAccess(fields);
        if (!access.TryGetValue("membersCanReadDefinitions", out var value) ||
            value.Kind != WritableFieldValueKind.Boolean ||
            value.BooleanValue is not bool result)
            throw InvalidSettings("access.membersCanReadDefinitions is required and must be a boolean.");
        return result;
    }

    private static bool? ReadPatchValue(WritableFields fields)
    {
        foreach (var field in fields.Values.Keys)
            if (field != "access")
                throw NonWritable(field);
        if (!fields.Values.TryGetValue("access", out var accessValue))
            return null;
        if (accessValue.Kind != WritableFieldValueKind.Object || accessValue.ObjectValue is null)
            throw InvalidSettings("access must be an object.");
        foreach (var field in accessValue.ObjectValue.Keys)
            if (field != "membersCanReadDefinitions")
                throw NonWritable($"access.{field}");
        if (!accessValue.ObjectValue.TryGetValue("membersCanReadDefinitions", out var setting))
            return null;
        if (setting.Kind != WritableFieldValueKind.Boolean || setting.BooleanValue is not bool result)
            throw InvalidSettings("access.membersCanReadDefinitions must be a boolean.");
        return result;
    }

    private static IReadOnlyDictionary<string, WritableFieldValue> ReadAccess(WritableFields fields)
    {
        foreach (var field in fields.Values.Keys)
            if (field != "access")
                throw NonWritable(field);
        if (!fields.Values.TryGetValue("access", out var value) ||
            value.Kind != WritableFieldValueKind.Object ||
            value.ObjectValue is null)
            throw InvalidSettings("access is required and must be an object.");
        foreach (var field in value.ObjectValue.Keys)
            if (field != "membersCanReadDefinitions")
                throw NonWritable($"access.{field}");
        return value.ObjectValue;
    }

    private static CampaignSettings Settings(bool value) =>
        new(new CampaignDefinitionAccessSettings(value));

    private static ApplicationFailureException NonWritable(string field) =>
        Failure(ApplicationFailureCategory.InvalidInput, "non_writable_field", $"The field '{field}' is not writable.");

    private static ApplicationFailureException InvalidSettings(string message) =>
        Failure(ApplicationFailureCategory.InvalidInput, "invalid_settings", message);

    private static ApplicationFailureException Failure(
        ApplicationFailureCategory category,
        string code,
        string message) => new(category, code, message);
}
