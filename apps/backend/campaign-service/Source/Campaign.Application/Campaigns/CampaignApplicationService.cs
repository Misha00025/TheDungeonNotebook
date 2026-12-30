using Tdn.Campaigns.Access;
using Tdn.Campaigns.Common;

namespace Tdn.Campaigns.Campaigns;

public sealed class CampaignApplicationService(ICampaignStore store)
{
    public async Task<CampaignListResult> ListAsync(
        Subject? subject,
        CampaignListQuery query,
        CancellationToken cancellationToken)
    {
        var current = CampaignAccessRules.RequireSubject(subject);
        if (current.Type == SubjectType.Group)
            throw Failure(ApplicationFailureCategory.Forbidden, "forbidden", "The operation is not permitted.");

        var sort = query.Sort?.Trim().ToLowerInvariant() switch
        {
            null or "id" => CampaignSort.Id,
            "name" => CampaignSort.Name,
            _ => throw Failure(ApplicationFailureCategory.InvalidInput, "invalid_sort", "sort must be 'id' or 'name'.")
        };
        var range = ListRange.Normalize(query.Offset, query.Limit, query.Order);

        return await store.ListAsync(
            new CampaignListFilter(current.Type, current.Id, current.CampaignId, query.Search, sort, range),
            cancellationToken);
    }

    public async Task<CampaignFull> CreateAsync(
        Subject? subject,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        var current = CampaignAccessRules.RequireSubject(subject);
        if (current.CampaignId is not null || current.Type == SubjectType.Group)
            throw Failure(ApplicationFailureCategory.Forbidden, "forbidden", "The operation is not permitted.");
        var name = ReadName(fields, required: true);

        var metadata = await store.CreateAsync(
            name!,
            current.Type == SubjectType.User ? current.Id : null,
            cancellationToken);
        var access = CampaignAccessRules.Resolve(
            current,
            metadata.Id,
            new CampaignAccessSnapshot(metadata, current.Type == SubjectType.User ? true : null));
        return ToFull(metadata, access);
    }

    public async Task<CampaignFull> GetAsync(
        Subject? subject,
        int campaignId,
        CancellationToken cancellationToken)
    {
        var current = CampaignAccessRules.RequireSubject(subject);
        var snapshot = await store.GetAccessSnapshotAsync(
            campaignId,
            current.Type == SubjectType.User ? current.Id : null,
            cancellationToken);
        var access = CampaignAccessRules.Resolve(current, campaignId, snapshot);
        var campaign = snapshot!.Campaign;
        return ToFull(campaign, access);
    }

    public async Task<CampaignMetadata> PutAsync(
        Subject? subject,
        int campaignId,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        var current = CampaignAccessRules.RequireSubject(subject);
        await RequireAdminSnapshot(current, campaignId, cancellationToken);
        var name = ReadName(fields, required: true);
        return await store.RenameAsync(campaignId, name!, cancellationToken)
            ?? throw NotFound();
    }

    public async Task<CampaignMetadata> PatchAsync(
        Subject? subject,
        int campaignId,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        var current = CampaignAccessRules.RequireSubject(subject);
        var snapshot = await RequireAdminSnapshot(current, campaignId, cancellationToken);
        var name = ReadName(fields, required: false);
        if (name is null)
            return snapshot.Campaign;
        return await store.RenameAsync(campaignId, name, cancellationToken)
            ?? throw NotFound();
    }

    private async Task<CampaignAccessSnapshot> RequireAdminSnapshot(
        Subject subject,
        int campaignId,
        CancellationToken cancellationToken)
    {
        var snapshot = await store.GetAccessSnapshotAsync(
            campaignId,
            subject.Type == SubjectType.User ? subject.Id : null,
            cancellationToken);
        var access = CampaignAccessRules.Resolve(subject, campaignId, snapshot);
        if (!access.IsAdmin)
            throw Failure(ApplicationFailureCategory.Forbidden, "forbidden", "The operation is not permitted.");
        return snapshot!;
    }

    private static string? ReadName(WritableFields fields, bool required)
    {
        foreach (var field in fields.Values.Keys)
            if (field != "name")
                throw Failure(ApplicationFailureCategory.InvalidInput, "non_writable_field", $"The field '{field}' is not writable.");

        if (!fields.Values.TryGetValue("name", out var value))
        {
            if (required)
                throw Failure(ApplicationFailureCategory.InvalidInput, "invalid_name", "A non-whitespace campaign name is required.");
            return null;
        }
        if (value.Kind != WritableFieldValueKind.String || !Campaign.IsValidName(value.StringValue))
            throw Failure(ApplicationFailureCategory.InvalidInput, "invalid_name", "A non-whitespace campaign name is required.");
        return value.StringValue!;
    }

    private static CampaignFull ToFull(CampaignMetadata metadata, CampaignAccess access) =>
        new(metadata.Id, metadata.Name, new CampaignPermissions(access.CanWrite, access.CanManageAccess));

    private static ApplicationFailureException NotFound() =>
        Failure(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");

    private static ApplicationFailureException Failure(
        ApplicationFailureCategory category,
        string code,
        string message) => new(category, code, message);
}
