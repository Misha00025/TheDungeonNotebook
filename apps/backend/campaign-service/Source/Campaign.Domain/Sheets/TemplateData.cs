using System.Text.Json;
using Tdn.Campaigns.Computation;

namespace Tdn.Campaigns.Sheets;

public sealed record BaseDefinition(
    string Key,
    string Title,
    string Description,
    ValueType ValueType,
    JsonElement Value,
    ChoiceOption[] Options,
    long TypeRevision = 1);

public sealed record RetiredBaseType(string Key, ValueType ValueType, long TypeRevision);
public sealed record VirtualFormulaChangePlan(Guid[] LockIds, Guid[] ReadIds);

public sealed record TemplateData(
    BaseDefinition[] BaseFields,
    VirtualDefinition[] VirtualFields,
    RetiredBaseType[] RetiredBaseTypes)
{
    public static TemplateData Empty { get; } = new([], [], []);

    public TemplateData Change(
        BaseDefinition[]? baseFields,
        VirtualDefinition[]? virtualFields,
        IReadOnlyDictionary<Guid, FormulaContent> formulas)
    {
        ValidateKeySpace(baseFields ?? BaseFields, virtualFields ?? VirtualFields);
        var previousVirtuals = IndexByKey(VirtualFields, field => field.Key);
        var proposedBases = baseFields is null
            ? BaseFields.Select(CopyField).ToArray()
            : ChangeBaseFields(baseFields);
        var proposedVirtuals = virtualFields is null
            ? VirtualFields.Select(CopyField).ToArray()
            : virtualFields.Select(CloneRequired).ToArray();
        var proposed = new TemplateData(proposedBases, proposedVirtuals, ChangeRetiredTypes(proposedBases));

        if (virtualFields is not null)
        {
            foreach (var field in proposedVirtuals)
            {
                previousVirtuals.TryGetValue(field.Key, out var previous);
                if (!RequiresBindingValidation(field, previous))
                    continue;

                IReadOnlyDictionary<string, FieldSource>? unchangedBindings =
                    previous is not null && previous.FormulaId == field.FormulaId
                        ? previous.Bindings
                        : null;
                FormulaRules.ValidateBindings(field.FormulaId, formulas, field.Bindings, proposed, unchangedBindings);
            }
        }

        return proposed;
    }

    public VirtualFormulaChangePlan PlanVirtualChange(VirtualDefinition[]? proposed)
    {
        if (proposed is null) return new VirtualFormulaChangePlan([], []);
        var previousByKey = IndexByKey(VirtualFields, field => field.Key);
        var newIds = new HashSet<Guid>();
        var readIds = new HashSet<Guid>();
        foreach (var nullableField in proposed)
        {
            var field = CloneRequired(nullableField);
            newIds.Add(field.FormulaId);
            previousByKey.TryGetValue(field.Key, out var previous);
            if (RequiresBindingValidation(field, previous))
                readIds.Add(field.FormulaId);
        }
        return new VirtualFormulaChangePlan(
            VirtualFields.Select(field => field.FormulaId).Concat(newIds).Distinct().ToArray(),
            readIds.ToArray());
    }

    private static bool RequiresBindingValidation(VirtualDefinition field, VirtualDefinition? previous) =>
        previous is null ||
        previous.FormulaId != field.FormulaId ||
        !BindingsEqual(previous.Bindings, field.Bindings);

    private BaseDefinition[] ChangeBaseFields(BaseDefinition[] proposed)
    {
        var activeByKey = IndexByKey(BaseFields, field => field.Key);
        var retiredByKey = new Dictionary<string, RetiredBaseType>(StringComparer.Ordinal);
        foreach (var field in RetiredBaseTypes)
            retiredByKey[field.Key] = field;
        var result = new BaseDefinition[proposed.Length];
        for (var index = 0; index < proposed.Length; index++)
        {
            var input = proposed[index] ?? throw Error("invalid_field", "Base field entries cannot be null.");
            if (input.Title is null || input.Description is null)
                throw Error("invalid_field", "Base field key, title, and description are required.");
            if (!Enum.IsDefined(input.ValueType))
                throw Error("invalid_value_type", "valueType is unknown.");
            if (!FieldValues.AreOptionsValid(input.ValueType, input.Options))
                throw Error("invalid_options", input.ValueType is not (ValueType.SingleChoice or ValueType.MultiChoice) &&
                    input.Options is { Length: > 0 }
                        ? "Options are only valid for choice fields."
                        : "Choice options must have unique non-whitespace optionKey values and a title.");
            if (!FieldValues.IsValueCompatible(input.ValueType, input.Value, input.Options))
                throw Error("invalid_value", "The value is incompatible with the field type or current options.");

            activeByKey.TryGetValue(input.Key, out var active);
            retiredByKey.TryGetValue(input.Key, out var retired);
            var oldType = active?.ValueType ?? retired?.ValueType;
            var oldRevision = active?.TypeRevision ?? retired?.TypeRevision;
            var revision = oldType is null
                ? 1
                : oldType == input.ValueType
                    ? oldRevision!.Value
                    : IncrementRevision(oldRevision!.Value);
            result[index] = input with
            {
                Value = input.Value.Clone(),
                Options = input.Options.ToArray(),
                TypeRevision = revision
            };
        }
        return result;
    }

    private RetiredBaseType[] ChangeRetiredTypes(BaseDefinition[] proposedBases)
    {
        var activeKeys = proposedBases.Select(field => field.Key).ToHashSet(StringComparer.Ordinal);
        var retired = new Dictionary<string, RetiredBaseType>(StringComparer.Ordinal);
        foreach (var field in RetiredBaseTypes)
        {
            if (field is null || string.IsNullOrWhiteSpace(field.Key) || !Enum.IsDefined(field.ValueType) || field.TypeRevision < 1)
                throw Error("invalid_template", "Retired base field type state is invalid.");
            if (!activeKeys.Contains(field.Key))
                retired[field.Key] = field;
        }
        foreach (var field in BaseFields)
            if (!activeKeys.Contains(field.Key))
                retired[field.Key] = new RetiredBaseType(field.Key, field.ValueType, field.TypeRevision);
        return retired.Values.ToArray();
    }

    private static void ValidateKeySpace(BaseDefinition[] bases, VirtualDefinition[] virtuals)
    {
        var keys = new HashSet<string>(StringComparer.Ordinal);
        foreach (var field in bases)
        {
            if (field is null)
                throw Error("invalid_field", "Base field entries cannot be null.");
            if (string.IsNullOrWhiteSpace(field.Key))
                throw Error("invalid_field", "Base field keys must not be blank.");
            if (!keys.Add(field.Key))
                throw Error("duplicate_field_key", "Template field keys must be non-empty and unique.");
        }
        foreach (var field in virtuals)
        {
            if (field is null)
                throw Error("invalid_virtual_field", "Virtual field entries cannot be null.");
            if (string.IsNullOrWhiteSpace(field.Key))
                throw Error("invalid_virtual_field", "Virtual field keys must not be blank.");
            if (!keys.Add(field.Key))
                throw Error("duplicate_field_key", "Template field keys must be non-empty and unique.");
        }
    }

    private static VirtualDefinition CloneRequired(VirtualDefinition? field)
    {
        if (field is null || field.Title is null || field.Description is null ||
            field.FormulaId == Guid.Empty || !Enum.IsDefined(field.ResultType) || field.Bindings is null)
            throw Error("invalid_virtual_field", "Virtual field key, title, description, resultType, formulaId, and bindings are required.");
        var bindings = new Dictionary<string, FieldSource>(StringComparer.Ordinal);
        foreach (var binding in field.Bindings)
            if (string.IsNullOrWhiteSpace(binding.Key) || binding.Value is null || !bindings.TryAdd(binding.Key, binding.Value))
                throw Error("invalid_binding", "Binding names must be non-empty and references must be present.");
        return field with { Bindings = bindings };
    }

    private static BaseDefinition CopyField(BaseDefinition field) =>
        field with { Value = field.Value.Clone(), Options = field.Options.ToArray() };

    private static VirtualDefinition CopyField(VirtualDefinition field) =>
        field with { Bindings = new Dictionary<string, FieldSource>(field.Bindings, StringComparer.Ordinal) };

    private static bool BindingsEqual(
        IReadOnlyDictionary<string, FieldSource> left,
        IReadOnlyDictionary<string, FieldSource> right)
    {
        if (left.Count != right.Count)
            return false;
        var rightByName = new Dictionary<string, FieldSource>(StringComparer.Ordinal);
        foreach (var pair in right)
            if (!rightByName.TryAdd(pair.Key, pair.Value))
                return false;
        return left.All(pair =>
            rightByName.TryGetValue(pair.Key, out var value) && Equals(pair.Value, value));
    }

    private static Dictionary<string, T> IndexByKey<T>(IEnumerable<T> values, Func<T, string> key) where T : class
    {
        var index = new Dictionary<string, T>(StringComparer.Ordinal);
        foreach (var value in values)
            index.TryAdd(key(value), value);
        return index;
    }

    private static long IncrementRevision(long revision) =>
        revision == long.MaxValue
            ? throw Error("invalid_type_revision", "A base field type revision cannot be incremented.")
            : revision + 1;

    private static SheetDomainException Error(string code, string message) => new(code, message);
}
