using System.Text.Json;
using Tdn.Campaigns.Computation;

namespace Tdn.Campaigns.Sheets;

public sealed record BaseValue(string Key, long TypeRevision, ValueType ValueType, JsonElement Value);
public sealed record BaseRange(string Key, long TypeRevision, ValueType ValueType, JsonElement Min, JsonElement Max);

public sealed record CharacterData(BaseValue[] BaseValues)
{
    public static CharacterData Empty { get; } = new([]);
}

public sealed record CreatureData(BaseValue[] BaseValues, BaseRange[] BaseRanges)
{
    public static CreatureData Empty { get; } = new([], []);
}

public sealed record ResolvedBaseField(
    string Key,
    string Title,
    string Description,
    ValueType ValueType,
    ChoiceOption[] Options,
    JsonElement EffectiveValue,
    bool IsExplicit);

public enum CreatureRuleStatus
{
    Unset,
    Compatible,
    Incompatible
}

public sealed record CreatureRule(BaseValue? Value, BaseRange? Range);

public sealed record ResolvedCreatureField(
    ResolvedBaseField Field,
    CreatureRule? Rule,
    CreatureRuleStatus RuleStatus)
{
    public BaseRange? CompatibleRange =>
        RuleStatus == CreatureRuleStatus.Compatible ? Rule?.Range : null;
}

public sealed record UnavailableCreatureRule(string Key, CreatureRule Rule);

public sealed record ResolvedCreatureSheet(
    ResolvedCreatureField[] BaseFields,
    UnavailableCreatureRule[] UnavailableRules);

public sealed record FieldChange(
    string Key,
    JsonElement Value = default,
    JsonElement Min = default,
    JsonElement Max = default);

public sealed record PreparedFieldChange(string Key, BaseValue? Value, BaseRange? Range);

public static class SheetFields
{
    public static bool IsApplicable(BaseDefinition field, BaseValue value) =>
        string.Equals(field.Key, value.Key, StringComparison.Ordinal) &&
        field.TypeRevision == value.TypeRevision &&
        field.ValueType == value.ValueType &&
        FieldValues.IsValueCompatible(field.ValueType, value.Value, field.Options);

    public static bool IsApplicable(BaseDefinition field, BaseRange range) =>
        string.Equals(field.Key, range.Key, StringComparison.Ordinal) &&
        field.TypeRevision == range.TypeRevision &&
        field.ValueType == range.ValueType &&
        FieldValues.IsRangeValid(field.ValueType, range.Min, range.Max);

    public static BaseValue[] GetApplicableValues(TemplateData template, CharacterData data)
    {
        var fields = IndexByKey(template.BaseFields, field => field.Key);
        return data.BaseValues.Where(value =>
            fields.TryGetValue(value.Key, out var field) && IsApplicable(field, value)).ToArray();
    }

    public static ResolvedBaseField[] ResolveCharacter(TemplateData template, CharacterData data)
    {
        var values = IndexByKey(data.BaseValues, value => value.Key);
        return template.BaseFields
            .Select(field => ResolveBase(field, values.GetValueOrDefault(field.Key)))
            .ToArray();
    }

    public static ResolvedCreatureSheet ResolveCreature(TemplateData template, CreatureData data)
    {
        var values = IndexByKey(data.BaseValues, value => value.Key);
        var ranges = IndexByKey(data.BaseRanges, range => range.Key);
        var fields = new ResolvedCreatureField[template.BaseFields.Length];
        for (var index = 0; index < template.BaseFields.Length; index++)
        {
            var field = template.BaseFields[index];
            values.TryGetValue(field.Key, out var value);
            ranges.TryGetValue(field.Key, out var range);
            var rule = value is not null
                ? new CreatureRule(value, null)
                : range is not null ? new CreatureRule(null, range) : null;
            var resolved = ResolveBase(field, value);
            var compatibleValue = resolved.IsExplicit;
            var compatibleRange = value is null && range is not null && IsApplicable(field, range);
            var status = rule is null
                ? CreatureRuleStatus.Unset
                : compatibleValue || compatibleRange
                    ? CreatureRuleStatus.Compatible
                    : CreatureRuleStatus.Incompatible;
            fields[index] = new ResolvedCreatureField(
                resolved,
                rule,
                status);
        }

        var activeKeys = template.BaseFields.Select(field => field.Key).ToHashSet(StringComparer.Ordinal);
        var unavailable = data.BaseValues
            .Where(value => !activeKeys.Contains(value.Key))
            .Select(value => new UnavailableCreatureRule(value.Key, new CreatureRule(value, null)))
            .Concat(data.BaseRanges
                .Where(range => !activeKeys.Contains(range.Key))
                .Select(range => new UnavailableCreatureRule(range.Key, new CreatureRule(null, range))))
            .ToArray();
        return new ResolvedCreatureSheet(fields, unavailable);
    }

    public static PreparedFieldChange[] PrepareCharacterChanges(
        TemplateData template,
        IReadOnlyList<FieldChange> changes) =>
        PrepareChanges(template, null, changes);

    public static PreparedFieldChange[] PrepareCreatureChanges(
        TemplateData template,
        CreatureData current,
        IReadOnlyList<FieldChange> changes) =>
        PrepareChanges(template, current, changes);

    private static PreparedFieldChange[] PrepareChanges(
        TemplateData template,
        CreatureData? creature,
        IReadOnlyList<FieldChange> changes)
    {
        var fields = IndexByKey(template.BaseFields, field => field.Key);
        var currentValues = creature is null
            ? new Dictionary<string, BaseValue>(StringComparer.Ordinal)
            : IndexByKey(creature.BaseValues, value => value.Key);
        var currentRanges = creature is null
            ? new Dictionary<string, BaseRange>(StringComparer.Ordinal)
            : IndexByKey(creature.BaseRanges, range => range.Key);
        var virtualKeys = template.VirtualFields.Select(field => field.Key).ToHashSet(StringComparer.Ordinal);
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var result = new PreparedFieldChange[changes.Count];

        for (var index = 0; index < changes.Count; index++)
        {
            var change = changes[index] ?? throw Error("invalid_value", "Field changes cannot be null.");
            if (string.IsNullOrWhiteSpace(change.Key))
                throw Error("unknown_field", "A field key is required.");
            if (!seen.Add(change.Key))
                throw Error("duplicate_field_key", "A field key can be changed only once per request.");

            if (!fields.TryGetValue(change.Key, out var field))
            {
                var isReset = change.Value.ValueKind == JsonValueKind.Null &&
                    change.Min.ValueKind == JsonValueKind.Undefined &&
                    change.Max.ValueKind == JsonValueKind.Undefined;
                if (creature is not null && isReset &&
                    (currentValues.ContainsKey(change.Key) || currentRanges.ContainsKey(change.Key)))
                {
                    result[index] = new PreparedFieldChange(change.Key, null, null);
                    continue;
                }
                if (virtualKeys.Contains(change.Key))
                    throw Error("invalid_value", "Only active base fields can receive values.");
                throw Error("unknown_field", "The field key is not active in this template.");
            }

            if (change.Value.ValueKind != JsonValueKind.Undefined)
            {
                if (change.Min.ValueKind != JsonValueKind.Undefined ||
                    change.Max.ValueKind != JsonValueKind.Undefined)
                    throw Error("invalid_range", "A fixed value cannot include range bounds.");
                if (change.Value.ValueKind == JsonValueKind.Null)
                {
                    result[index] = new PreparedFieldChange(change.Key, null, null);
                    continue;
                }
                if (!FieldValues.IsValueCompatible(field.ValueType, change.Value, field.Options))
                    throw Error("invalid_value", "The value is incompatible with the field type or current options.");
                result[index] = new PreparedFieldChange(
                    change.Key,
                    new BaseValue(change.Key, field.TypeRevision, field.ValueType, change.Value.Clone()),
                    null);
                continue;
            }

            if (creature is null)
                throw Error("invalid_range", "Character fields accept only fixed values or resets.");
            if (change.Min.ValueKind == JsonValueKind.Undefined &&
                change.Max.ValueKind == JsonValueKind.Undefined)
                throw Error("invalid_range", "A range requires at least one bound.");
            if (change.Min.ValueKind == JsonValueKind.Null ||
                change.Max.ValueKind == JsonValueKind.Null)
                throw Error("invalid_range", "Range bounds cannot be null.");

            currentRanges.TryGetValue(change.Key, out var existingRange);
            if (existingRange is null &&
                (change.Min.ValueKind == JsonValueKind.Undefined ||
                 change.Max.ValueKind == JsonValueKind.Undefined))
                throw Error("invalid_range", "A new range requires both bounds.");
            var min = change.Min.ValueKind == JsonValueKind.Undefined ? existingRange!.Min : change.Min;
            var max = change.Max.ValueKind == JsonValueKind.Undefined ? existingRange!.Max : change.Max;
            if (!FieldValues.IsRangeValid(field.ValueType, min, max))
                throw Error("invalid_range", "Range bounds must match the field type and be ordered.");
            result[index] = new PreparedFieldChange(
                change.Key,
                null,
                new BaseRange(change.Key, field.TypeRevision, field.ValueType, min.Clone(), max.Clone()));
        }
        return result;
    }

    private static Dictionary<string, T> IndexByKey<T>(IEnumerable<T> values, Func<T, string> key) where T : class
    {
        var index = new Dictionary<string, T>(StringComparer.Ordinal);
        foreach (var value in values)
            index.TryAdd(key(value), value);
        return index;
    }

    private static ResolvedBaseField ResolveBase(BaseDefinition field, BaseValue? value)
    {
        var isExplicit = value is not null && IsApplicable(field, value);
        return new ResolvedBaseField(
            field.Key,
            field.Title,
            field.Description,
            field.ValueType,
            field.Options,
            isExplicit ? value!.Value : field.Value,
            isExplicit);
    }

    private static SheetDomainException Error(string code, string message) => new(code, message);
}
