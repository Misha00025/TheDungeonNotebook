namespace Tdn.Campaigns.Common;

public enum ApplicationFailureCategory
{
    Unauthenticated,
    Forbidden,
    NotFound,
    InvalidInput,
    Conflict
}

public sealed class ApplicationFailureException(
    ApplicationFailureCategory category,
    string code,
    string message) : Exception(message)
{
    public ApplicationFailureCategory Category { get; } = category;
    public string Code { get; } = code;
}
