using System.Text.Json;

namespace Tdn.Campaigns.Sheets;

public enum ValueType
{
    Integer,
    Number,
    String,
    Boolean,
    SingleChoice,
    MultiChoice
}

public sealed record ChoiceOption(string OptionKey, string Title);

public static class FieldValues
{
    public static bool TryInteger(JsonElement value, out long result)
    {
        result = default;
        if (value.ValueKind != JsonValueKind.Number)
            return false;
        if (value.TryGetInt64(out result))
            return true;
        if (!value.TryGetDecimal(out var candidate) ||
            decimal.Truncate(candidate) != candidate ||
            candidate < long.MinValue ||
            candidate > long.MaxValue)
            return false;
        result = decimal.ToInt64(candidate);
        return JsonElement.DeepEquals(value, JsonSerializer.SerializeToElement(result));
    }

    public static bool TryNumber(JsonElement value, out double result)
    {
        result = default;
        return value.ValueKind == JsonValueKind.Number &&
            value.TryGetDouble(out result) &&
            double.IsFinite(result);
    }

    public static bool AreOptionsValid(ValueType type, ChoiceOption[] options)
    {
        if (!Enum.IsDefined(type) || options is null)
            return false;
        if (type is not (ValueType.SingleChoice or ValueType.MultiChoice) && options.Length != 0)
            return false;
        var keys = new HashSet<string>(StringComparer.Ordinal);
        return options.All(option =>
            option is not null &&
            !string.IsNullOrWhiteSpace(option.OptionKey) &&
            option.Title is not null &&
            keys.Add(option.OptionKey));
    }

    public static bool IsValueCompatible(ValueType type, JsonElement value, ChoiceOption[] options)
    {
        options ??= [];
        return type switch
        {
            ValueType.Integer => TryInteger(value, out _),
            ValueType.Number => TryNumber(value, out _),
            ValueType.String => value.ValueKind == JsonValueKind.String,
            ValueType.Boolean => value.ValueKind is JsonValueKind.True or JsonValueKind.False,
            ValueType.SingleChoice => value.ValueKind == JsonValueKind.String &&
                options.Any(option => option is not null && string.Equals(option.OptionKey, value.GetString(), StringComparison.Ordinal)),
            ValueType.MultiChoice => IsMultiChoice(value, options),
            _ => false
        };
    }

    public static bool IsRangeValid(ValueType type, JsonElement min, JsonElement max)
    {
        return type switch
        {
            ValueType.Integer => TryIntegerRange(min, max, out _, out _),
            ValueType.Number => TryNumberRange(min, max, out _, out _),
            _ => false
        };
    }

    public static bool TryIntegerRange(JsonElement min, JsonElement max, out long minimum, out long maximum)
    {
        minimum = default;
        maximum = default;
        return TryInteger(min, out minimum) &&
            TryInteger(max, out maximum) &&
            minimum <= maximum;
    }

    public static bool TryNumberRange(JsonElement min, JsonElement max, out double minimum, out double maximum)
    {
        minimum = default;
        maximum = default;
        return TryNumber(min, out minimum) &&
            TryNumber(max, out maximum) &&
            minimum <= maximum;
    }

    private static bool IsMultiChoice(JsonElement value, ChoiceOption[] options)
    {
        if (value.ValueKind != JsonValueKind.Array)
            return false;
        var allowed = options.Where(option => option is not null).Select(option => option.OptionKey).ToHashSet(StringComparer.Ordinal);
        var selected = new HashSet<string>(StringComparer.Ordinal);
        foreach (var item in value.EnumerateArray())
            if (item.ValueKind != JsonValueKind.String ||
                item.GetString() is not { } key ||
                !allowed.Contains(key) ||
                !selected.Add(key))
                return false;
        return true;
    }
}
