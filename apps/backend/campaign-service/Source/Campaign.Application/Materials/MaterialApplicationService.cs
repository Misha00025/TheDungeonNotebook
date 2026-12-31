using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;

namespace Tdn.Campaigns.Materials;

public sealed class MaterialApplicationService(
    ICampaignAccess campaignAccess,
    IMaterialStore store,
    IMaterialSettingsStore settings,
    IMaterialFiles files)
{
    public async Task<byte[]> GetDocumentAsync(
        Subject? subject,
        int campaignId,
        MaterialArea area,
        Guid materialId,
        MaterialDocument document,
        CancellationToken cancellationToken)
    {
        await RequireDocumentOwnerAsync(
            subject, campaignId, area, materialId, document, requireAdmin: false, cancellationToken: cancellationToken);
        return await files.ReadAsync(area, campaignId, materialId, document, cancellationToken);
    }

    public async Task PutDocumentAsync(
        Subject? subject,
        int campaignId,
        MaterialArea area,
        Guid materialId,
        MaterialDocument document,
        byte[] content,
        CancellationToken cancellationToken)
    {
        await RequireDocumentOwnerAsync(
            subject, campaignId, area, materialId, document, requireAdmin: true, cancellationToken: cancellationToken);
        if (!System.Text.Unicode.Utf8.IsValid(content))
            throw Invalid("invalid_request", "The Markdown document must be valid UTF-8.");

        using var staged = content.Length == 0
            ? null
            : await files.PrepareAsync(area, campaignId, materialId, document, content, cancellationToken);
        await WithAdminAsync(subject, campaignId, async ct =>
        {
            if (await store.GetAsync(area, campaignId, materialId, isAdmin: true, ct) is null)
                throw NotFound();
            if (staged is null)
                await files.DeleteAsync(area, campaignId, materialId, document, ct);
            else
                staged.Publish();
            return true;
        }, cancellationToken);
    }

    public async Task<MaterialPage> ListAsync(
        Subject? subject,
        int campaignId,
        MaterialArea area,
        MaterialListQuery query,
        CancellationToken cancellationToken)
    {
        var access = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        var sort = query.Sort?.Trim().ToLowerInvariant() switch
        {
            null or "title" => MaterialSort.Title,
            "id" => MaterialSort.Id,
            _ => throw Invalid("invalid_sort", "sort must be 'title' or 'id'.")
        };
        var range = ListRange.Normalize(query.Offset, query.Limit, query.Order);
        return await store.ListAsync(
            area,
            new MaterialListFilter(
                campaignId,
                access.IsAdmin,
                NormalizeSearch(query.Search),
                query.TypeKey,
                query.Tag,
                sort,
                range),
            cancellationToken);
    }

    public async Task<Material> GetAsync(
        Subject? subject,
        int campaignId,
        MaterialArea area,
        Guid materialId,
        CancellationToken cancellationToken)
    {
        var access = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        return await store.GetAsync(area, campaignId, materialId, access.IsAdmin, cancellationToken)
            ?? throw NotFound();
    }

    public Task<Material> CreateAsync(
        Subject? subject,
        int campaignId,
        MaterialArea area,
        WritableFields fields,
        CancellationToken cancellationToken) =>
        WithAdminAsync(subject, campaignId, async ct =>
        {
            var input = ReadCreate(fields);
            if (input.TypeKey is not null)
                await RequireSelectionAsync(area, campaignId, input.TypeKey, ct);

            var material = Domain(() => Material.Create(
                area,
                Guid.NewGuid(),
                campaignId,
                input.Title,
                input.Description,
                input.TypeKey,
                input.Tags));
            store.Add(material);
            return material;
        }, cancellationToken);

    public Task<Material> PutAsync(
        Subject? subject,
        int campaignId,
        MaterialArea area,
        Guid materialId,
        WritableFields fields,
        CancellationToken cancellationToken) =>
        ChangeAsync(subject, campaignId, area, materialId, fields, isPut: true, cancellationToken);

    public Task<Material> PatchAsync(
        Subject? subject,
        int campaignId,
        MaterialArea area,
        Guid materialId,
        WritableFields fields,
        CancellationToken cancellationToken) =>
        ChangeAsync(subject, campaignId, area, materialId, fields, isPut: false, cancellationToken);

    public async Task DeleteAsync(
        Subject? subject,
        int campaignId,
        MaterialArea area,
        Guid materialId,
        CancellationToken cancellationToken)
    {
        var deleted = await WithAdminAsync(subject, campaignId, async ct =>
        {
            var material = await store.GetAsync(area, campaignId, materialId, isAdmin: true, ct);
            if (material is null)
                return false;
            store.Remove(material);
            return true;
        }, cancellationToken);

        if (!deleted)
            throw NotFound();

        await PostCommitCleanup.TryAsync(ct => files.DeleteAsync(
            area, campaignId, materialId, MaterialDocument.Content, ct));
        await PostCommitCleanup.TryAsync(ct => files.DeleteAsync(
            area, campaignId, materialId, MaterialDocument.Secrets, ct));
    }

    public Task<MaterialSettings> GetSettingsAsync(
        Subject? subject,
        int campaignId,
        MaterialArea area,
        CancellationToken cancellationToken) =>
        Settings(area).GetAsync(subject, campaignId, cancellationToken);

    public Task<MaterialSettings> PutSettingsAsync(
        Subject? subject,
        int campaignId,
        MaterialArea area,
        WritableFields fields,
        CancellationToken cancellationToken) =>
        ChangeSettingsAsync(subject, campaignId, area, fields, isPut: true, cancellationToken);

    public Task<MaterialSettings> PatchSettingsAsync(
        Subject? subject,
        int campaignId,
        MaterialArea area,
        WritableFields fields,
        CancellationToken cancellationToken) =>
        ChangeSettingsAsync(subject, campaignId, area, fields, isPut: false, cancellationToken);

    private Task<MaterialSettings> ChangeSettingsAsync(
        Subject? subject,
        int campaignId,
        MaterialArea area,
        WritableFields fields,
        bool isPut,
        CancellationToken cancellationToken)
    {
        CampaignAccessRules.RequireSubject(subject);
        return store.WithCampaignLockAsync(campaignId, ct =>
            Settings(area).ChangeAsync(
                subject,
                campaignId,
                () => ReadSettings(fields, isPut),
                async (proposed, saveCt) =>
                {
                    var current = await Settings(area).GetEffectiveAsync(campaignId, saveCt);
                    var proposedKeys = proposed.Types.Select(type => type.Key).ToHashSet(StringComparer.Ordinal);
                    var removedKeys = current.Types
                        .Select(type => type.Key)
                        .Where(key => !proposedKeys.Contains(key))
                        .ToArray();
                    if (removedKeys.Length != 0)
                    {
                        var usage = await store.CountTypeUsageAsync(area, campaignId, removedKeys, saveCt);
                        foreach (var key in removedKeys)
                            if (usage.TryGetValue(key, out var usageCount) && usageCount > 0)
                                throw new SettingOptionInUseException(key, usageCount);
                    }

                    await settings.SetAsync(area, campaignId, proposed, saveCt);
                    return proposed;
                },
                ct),
            cancellationToken);
    }

    private Task<Material> ChangeAsync(
        Subject? subject,
        int campaignId,
        MaterialArea area,
        Guid materialId,
        WritableFields fields,
        bool isPut,
        CancellationToken cancellationToken) =>
        WithAdminAsync(subject, campaignId, async ct =>
        {
            var material = await store.GetAsync(area, campaignId, materialId, isAdmin: true, ct)
                ?? throw NotFound();
            var change = isPut ? ReadPut(fields) : ReadPatch(fields, material);
            if (change.HasTypeKey && change.TypeKey is not null)
                await RequireSelectionAsync(area, campaignId, change.TypeKey, ct);

            return Domain(() =>
            {
                material.Change(
                    change.Title,
                    change.Description,
                    change.TypeKey,
                    change.Tags,
                    change.IsPublic);
                return material;
            });
        }, cancellationToken);

    private Task<TResult> WithAdminAsync<TResult>(
        Subject? subject,
        int campaignId,
        Func<CancellationToken, Task<TResult>> operation,
        CancellationToken cancellationToken)
    {
        CampaignAccessRules.RequireSubject(subject);
        return store.WithCampaignLockAsync(campaignId, async ct =>
        {
            var access = await campaignAccess.GetAccessAsync(subject, campaignId, ct);
            RequireAdmin(access);
            return await operation(ct);
        }, cancellationToken);
    }

    private async Task<Material> RequireDocumentOwnerAsync(
        Subject? subject,
        int campaignId,
        MaterialArea area,
        Guid materialId,
        MaterialDocument document,
        bool requireAdmin,
        CancellationToken cancellationToken)
    {
        var access = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        if (requireAdmin || document == MaterialDocument.Secrets)
            RequireAdmin(access);
        return await store.GetAsync(area, campaignId, materialId, access.IsAdmin, cancellationToken)
            ?? throw NotFound();
    }

    private async Task RequireSelectionAsync(
        MaterialArea area,
        int campaignId,
        string key,
        CancellationToken cancellationToken)
    {
        var effective = await Settings(area).GetEffectiveAsync(campaignId, cancellationToken);
        Domain(() => effective.RequireSelection(key));
    }

    private ScopedSettings<MaterialSettings> Settings(MaterialArea area) =>
        new(
            campaignAccess,
            (campaignId, cancellationToken) => settings.GetAsync(area, campaignId, cancellationToken),
            () => MaterialSettings.Defaults(area));

    private static CreateInput ReadCreate(WritableFields fields)
    {
        CheckFields(fields.Values, "title", "description", "tags", "typeKey");
        return new CreateInput(
            ReadRequiredString(fields.Values, "title"),
            ReadRequiredString(fields.Values, "description"),
            fields.Values.TryGetValue("typeKey", out var typeKey) ? ReadTypeKey(typeKey) : null,
            ReadTags(fields.Values));
    }

    private static ChangeInput ReadPut(WritableFields fields)
    {
        CheckFields(fields.Values, "title", "description", "tags", "typeKey", "isPublic");
        if (!fields.Values.TryGetValue("isPublic", out var publicValue) ||
            publicValue.Kind != WritableFieldValueKind.Boolean ||
            publicValue.BooleanValue is not bool isPublic)
            throw Invalid("invalid_material", "isPublic is required and must be a boolean.");

        return new ChangeInput(
            ReadRequiredString(fields.Values, "title"),
            ReadRequiredString(fields.Values, "description"),
            fields.Values.TryGetValue("typeKey", out var typeKey) ? ReadTypeKey(typeKey) : null,
            HasTypeKey: true,
            ReadTags(fields.Values),
            isPublic);
    }

    private static ChangeInput ReadPatch(WritableFields fields, Material material)
    {
        CheckFields(fields.Values, "title", "description", "tags", "typeKey", "isPublic");
        var hasTypeKey = fields.Values.TryGetValue("typeKey", out var typeKeyValue);
        return new ChangeInput(
            fields.Values.TryGetValue("title", out var titleValue)
                ? ReadString(titleValue, "invalid_title", "title")
                : material.Title,
            fields.Values.TryGetValue("description", out var descriptionValue)
                ? ReadString(descriptionValue, "invalid_material", "description")
                : material.Description,
            hasTypeKey ? ReadTypeKey(typeKeyValue!) : material.TypeKey,
            hasTypeKey,
            fields.Values.TryGetValue("tags", out var tagsValue)
                ? ReadTags(tagsValue)
                : material.Tags,
            fields.Values.TryGetValue("isPublic", out var publicValue)
                ? ReadBoolean(publicValue, "isPublic")
                : material.IsPublic);
    }

    private static string ReadRequiredString(
        IReadOnlyDictionary<string, WritableFieldValue> fields,
        string field) =>
        fields.TryGetValue(field, out var value)
            ? ReadString(value, field == "title" ? "invalid_title" : "invalid_material", field)
            : throw Invalid(field == "title" ? "invalid_title" : "invalid_material", $"{field} is required.");

    private static string ReadString(WritableFieldValue value, string code, string field) =>
        value.Kind == WritableFieldValueKind.String && value.StringValue is not null
            ? value.StringValue
            : throw Invalid(code, $"{field} must be a string.");

    private static string? ReadTypeKey(WritableFieldValue value)
    {
        if (value.Kind == WritableFieldValueKind.Null)
            return null;
        if (value.Kind != WritableFieldValueKind.String || value.StringValue is null)
            throw Invalid("invalid_material_type", "typeKey must be a string or null.");
        return value.StringValue;
    }

    private static string[] ReadTags(IReadOnlyDictionary<string, WritableFieldValue> fields) =>
        fields.TryGetValue("tags", out var value)
            ? ReadTags(value)
            : throw Invalid("invalid_material", "tags is required.");

    private static string[] ReadTags(WritableFieldValue value)
    {
        if (value.Kind != WritableFieldValueKind.Array || value.ArrayValue is null)
            throw Invalid("invalid_material", "tags must be an array of non-empty strings.");
        return value.ArrayValue.Select(tag =>
        {
            if (tag.Kind != WritableFieldValueKind.String || string.IsNullOrEmpty(tag.StringValue))
                throw Invalid("invalid_material", "tags must be an array of non-empty strings.");
            return tag.StringValue;
        }).ToArray()!;
    }

    private static bool ReadBoolean(WritableFieldValue value, string field) =>
        value.Kind == WritableFieldValueKind.Boolean && value.BooleanValue is bool result
            ? result
            : throw Invalid("invalid_material", $"{field} must be a boolean.");

    private static string? NormalizeSearch(string? search)
    {
        var normalized = search?.Trim();
        return string.IsNullOrEmpty(normalized) ? null : normalized;
    }

    private static void CheckFields(IReadOnlyDictionary<string, WritableFieldValue> fields, params string[] allowed)
    {
        foreach (var field in fields.Keys)
            if (!allowed.Contains(field, StringComparer.Ordinal))
                throw Invalid("non_writable_field", $"The field '{field}' is not writable.");
    }

    private static MaterialSettings? ReadSettings(WritableFields fields, bool isPut)
    {
        CheckFields(fields.Values, "types");
        if (!fields.Values.TryGetValue("types", out var value))
        {
            if (isPut)
                throw Invalid("invalid_settings", "types is required.");
            return null;
        }
        if (value.Kind != WritableFieldValueKind.Array || value.ArrayValue is null)
            throw Invalid("invalid_settings", "types must be an array.");

        var types = value.ArrayValue.Select(item =>
        {
            if (item.Kind != WritableFieldValueKind.Object || item.ObjectValue is null)
                throw Invalid("invalid_settings", "Each type must be an object.");
            CheckFields(item.ObjectValue, "key", "name");
            if (!item.ObjectValue.TryGetValue("key", out var keyValue) ||
                !item.ObjectValue.TryGetValue("name", out var nameValue))
                throw Invalid("invalid_settings", "Each type requires key and name strings.");
            return new MaterialType(
                ReadString(keyValue, "invalid_settings", "key"),
                ReadString(nameValue, "invalid_settings", "name"));
        }).ToArray();

        return Domain(() => new MaterialSettings(types));
    }

    private static void RequireAdmin(CampaignAccess access)
    {
        if (!access.IsAdmin)
            throw new ApplicationFailureException(
                ApplicationFailureCategory.Forbidden,
                "forbidden",
                "The operation is not permitted.");
    }

    private static T Domain<T>(Func<T> action)
    {
        try
        {
            return action();
        }
        catch (MaterialDomainException exception)
        {
            throw Invalid(exception.Code, exception.Message);
        }
    }

    private static void Domain(Action action)
    {
        try
        {
            action();
        }
        catch (MaterialDomainException exception)
        {
            throw Invalid(exception.Code, exception.Message);
        }
    }

    private static ApplicationFailureException NotFound() =>
        new(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");

    private static ApplicationFailureException Invalid(string code, string message) =>
        new(ApplicationFailureCategory.InvalidInput, code, message);

    private sealed record CreateInput(string Title, string Description, string? TypeKey, string[] Tags);

    private sealed record ChangeInput(
        string Title,
        string Description,
        string? TypeKey,
        bool HasTypeKey,
        string[] Tags,
        bool IsPublic);
}
