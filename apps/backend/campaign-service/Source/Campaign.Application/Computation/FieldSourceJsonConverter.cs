using System.Text.Json;
using System.Text.Json.Serialization;

namespace Tdn.Campaigns.Computation;

public sealed class FieldSourceJsonConverter(bool allowStoredBsonShape = false) : JsonConverter<FieldSource>
{
    public override bool HandleNull => true;

    public override FieldSource Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        using var document = JsonDocument.ParseValue(ref reader);
        var root = document.RootElement;
        if (root.ValueKind != JsonValueKind.Object)
            throw new JsonException("A field source must be an object.");

        FieldSourceKind? kind = null;
        string? fieldKey = null;
        double? value = null;
        var hasFieldKey = false;
        var hasValue = false;
        var properties = new HashSet<string>(StringComparer.Ordinal);
        foreach (var property in root.EnumerateObject())
        {
            var logicalName = property.Name switch
            {
                "kind" or "Kind" => "kind",
                "fieldKey" or "FieldKey" => "fieldKey",
                "value" or "Value" => "value",
                _ => property.Name
            };
            if (!properties.Add(logicalName))
                throw new JsonException("Duplicate field source property.");
            switch (property.Name)
            {
                case "kind":
                case "Kind" when allowStoredBsonShape:
                    kind = ReadKind(property.Value);
                    break;
                case "fieldKey":
                case "FieldKey" when allowStoredBsonShape:
                    hasFieldKey = true;
                    if (property.Value.ValueKind != JsonValueKind.String ||
                        string.IsNullOrWhiteSpace(fieldKey = property.Value.GetString()))
                        throw new JsonException("A field key must be a non-empty string.");
                    break;
                case "value":
                case "Value" when allowStoredBsonShape:
                    hasValue = true;
                    if (property.Value.ValueKind != JsonValueKind.Number ||
                        !property.Value.TryGetDouble(out var number) || !double.IsFinite(number))
                        throw new JsonException("A constant must be a finite number.");
                    value = number;
                    break;
                default:
                    throw new JsonException("Unknown field source property.");
            }
        }

        if (kind is null)
            throw new JsonException("A field source kind is required.");
        return kind.Value switch
        {
            FieldSourceKind.Base or FieldSourceKind.Virtual when hasFieldKey && !hasValue =>
                new FieldSource(kind.Value, fieldKey),
            FieldSourceKind.Constant when hasValue && !hasFieldKey =>
                new FieldSource(kind.Value, Value: value),
            _ => throw new JsonException("The field source shape is invalid.")
        };
    }

    public override void Write(Utf8JsonWriter writer, FieldSource source, JsonSerializerOptions options)
    {
        if (!FormulaRules.IsStructurallyValid(source))
            throw new JsonException("The field source shape is invalid.");
        writer.WriteStartObject();
        writer.WriteString("kind", source.Kind.ToString());
        switch (source.Kind)
        {
            case FieldSourceKind.Base or FieldSourceKind.Virtual:
                writer.WriteString("fieldKey", source.FieldKey);
                break;
            case FieldSourceKind.Constant:
                writer.WriteNumber("value", source.Value!.Value);
                break;
            default:
                throw new JsonException("The field source shape is invalid.");
        }
        writer.WriteEndObject();
    }

    private FieldSourceKind ReadKind(JsonElement value)
    {
        if (value.ValueKind == JsonValueKind.String)
            return value.GetString() switch
            {
                "Base" => FieldSourceKind.Base,
                "Virtual" => FieldSourceKind.Virtual,
                "Constant" => FieldSourceKind.Constant,
                _ => throw new JsonException("A field source kind is invalid.")
            };
        if (allowStoredBsonShape && value.ValueKind == JsonValueKind.Number &&
            value.TryGetInt32(out var numeric) && Enum.IsDefined(typeof(FieldSourceKind), numeric))
            return (FieldSourceKind)numeric;
        throw new JsonException("A field source kind is invalid.");
    }
}
