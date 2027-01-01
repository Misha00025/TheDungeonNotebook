using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;

namespace Tdn.Campaigns.Common;

public sealed record NamedListQuery(
    string? Search = null,
    string? Sort = null,
    string? Order = null,
    int? Offset = null,
    int? Limit = null);

public sealed record NamedListFilter(string? Search, bool SortById, ListRange Range);

public sealed record NamedListPage<T>(IReadOnlyList<T> Items, int Total);

public static class NamedListSelection
{
    public static NamedListFilter Normalize(NamedListQuery query)
    {
        var sort = query.Sort?.Trim().ToLowerInvariant() switch
        {
            null or "name" => false,
            "id" => true,
            _ => throw new ApplicationFailureException(
                ApplicationFailureCategory.InvalidInput, "invalid_sort", "sort must be 'name' or 'id'.")
        };
        var search = string.IsNullOrWhiteSpace(query.Search) ? null : query.Search.Trim();
        return new NamedListFilter(search, sort, ListRange.Normalize(query.Offset, query.Limit, query.Order));
    }
}

public static class NamedResourceRules
{
    public static void RequireNameDescriptionChange(string? name, string? description, bool replace)
    {
        if (replace || name is not null) RequireName(name);
        if (replace && description is null)
            throw Invalid("name and description are required.");
    }

    public static void RequireName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new ApplicationFailureException(
                ApplicationFailureCategory.InvalidInput, "invalid_name", "Name must not be blank.");
    }

    public static ApplicationFailureException Invalid(string message) =>
        new(ApplicationFailureCategory.InvalidInput, "invalid_request", message);

    public static T ValidateDomain<T>(Func<T> operation)
    {
        try { return operation(); }
        catch (Tdn.Campaigns.Computation.SheetDomainException exception)
        {
            throw new ApplicationFailureException(
                ApplicationFailureCategory.InvalidInput, exception.Code, exception.Message);
        }
    }

    public static void RequireSubject(Subject? subject) =>
        _ = CampaignAccessRules.RequireSubject(subject);

    public static async Task RequireAdminAsync(
        ICampaignAccess access, Subject? subject, int campaignId, CancellationToken cancellationToken)
    {
        if (!(await access.GetAccessAsync(subject, campaignId, cancellationToken)).IsAdmin)
            throw new ApplicationFailureException(
                ApplicationFailureCategory.Forbidden, "forbidden", "The operation is not permitted.");
    }
}
