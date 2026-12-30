using System.Text.Json;
using Tdn.Campaigns.Common;

namespace Tdn.Campaigns.Http;

public static class WritableObjectReader
{
    public static WritableFields Parse(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.Object)
            throw new CampaignApiInputException("invalid_request", "The request body must be a JSON object.");

        return new WritableFields(ParseProperties(value));
    }

    public static IReadOnlyList<WritableFieldValue> ParseArray(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.Array)
            throw new CampaignApiInputException("invalid_request", "The request body must be a JSON array.");
        return value.EnumerateArray().Select(ParseValue).ToArray();
    }

    private static IReadOnlyDictionary<string, WritableFieldValue> ParseProperties(JsonElement value)
    {
        var fields = new Dictionary<string, WritableFieldValue>(StringComparer.Ordinal);
        foreach (var property in value.EnumerateObject())
        {
            var fieldValue = ParseValue(property.Value);
            if (!fields.TryAdd(property.Name, fieldValue))
                throw new CampaignApiInputException("duplicate_field", $"The field '{property.Name}' occurs more than once.");
        }

        return fields;
    }

    private static WritableFieldValue ParseValue(JsonElement value) =>
        value.ValueKind switch
        {
            JsonValueKind.Null => new WritableFieldValue(WritableFieldValueKind.Null),
            JsonValueKind.String => new WritableFieldValue(WritableFieldValueKind.String, value.GetString()),
            JsonValueKind.True => new WritableFieldValue(WritableFieldValueKind.Boolean, BooleanValue: true),
            JsonValueKind.False => new WritableFieldValue(WritableFieldValueKind.Boolean, BooleanValue: false),
            JsonValueKind.Number when value.TryGetInt32(out var number) =>
                new WritableFieldValue(WritableFieldValueKind.Integer, IntegerValue: number),
            JsonValueKind.Object => new WritableFieldValue(
                WritableFieldValueKind.Object,
                ObjectValue: ParseProperties(value)),
            JsonValueKind.Array => new WritableFieldValue(
                WritableFieldValueKind.Array,
                ArrayValue: value.EnumerateArray().Select(ParseValue).ToArray()),
            _ => new WritableFieldValue(WritableFieldValueKind.Other)
        };
}

public sealed class CampaignApiInputException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}
