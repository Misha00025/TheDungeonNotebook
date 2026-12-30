namespace Tdn.Campaigns.Common;

public enum WritableFieldValueKind
{
    Null,
    String,
    Boolean,
    Object,
    Integer,
    Array,
    Other
}

public sealed record WritableFieldValue(
    WritableFieldValueKind Kind,
    string? StringValue = null,
    bool? BooleanValue = null,
    IReadOnlyDictionary<string, WritableFieldValue>? ObjectValue = null,
    int? IntegerValue = null,
    IReadOnlyList<WritableFieldValue>? ArrayValue = null);

public sealed record WritableFields(IReadOnlyDictionary<string, WritableFieldValue> Values);
