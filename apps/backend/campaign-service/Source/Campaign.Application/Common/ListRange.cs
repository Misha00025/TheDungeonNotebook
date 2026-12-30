namespace Tdn.Campaigns.Common;

public enum ListDirection
{
    Ascending,
    Descending
}

public sealed record ListRange(int Offset, int? Limit, ListDirection Direction)
{
    public static ListRange Normalize(int? offset, int? limit, string? order)
    {
        if (offset is < 0)
            throw Invalid("invalid_offset", "offset must be nonnegative.");
        if (limit is <= 0)
            throw Invalid("invalid_limit", "limit must be positive.");

        var direction = order?.Trim().ToLowerInvariant() switch
        {
            null or "asc" => ListDirection.Ascending,
            "desc" => ListDirection.Descending,
            _ => throw Invalid("invalid_order", "order must be 'asc' or 'desc'.")
        };

        return new ListRange(offset ?? 0, limit, direction);
    }

    private static ApplicationFailureException Invalid(string code, string message) =>
        new(ApplicationFailureCategory.InvalidInput, code, message);
}
