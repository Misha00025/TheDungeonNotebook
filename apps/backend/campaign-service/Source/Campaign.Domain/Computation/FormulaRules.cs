using Tdn.Campaigns.Sheets;
using SheetValueType = Tdn.Campaigns.Sheets.ValueType;

namespace Tdn.Campaigns.Computation;

public sealed class SheetDomainException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}

public static class FormulaRules
{
    public static FormulaContent Validate(string? expression, string[]? parameters)
    {
        return Validate(expression, parameters, out _);
    }

    private static FormulaContent Validate(string? expression, string[]? parameters, out PreparedExpression prepared)
    {
        if (string.IsNullOrWhiteSpace(expression) ||
            parameters is null ||
            parameters.Any(string.IsNullOrWhiteSpace) ||
            parameters.Distinct(StringComparer.Ordinal).Count() != parameters.Length)
            throw Error("invalid_formula", "Expression and unique non-empty parameter names are required.");

        try
        {
            prepared = ExpressionAdapter.Prepare(expression);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception)
        {
            throw Error("invalid_formula", "The formula expression is invalid.");
        }

        var declared = parameters.ToHashSet(StringComparer.Ordinal);
        if (prepared.ParameterNames.Any(name => !declared.Contains(name)))
            throw Error("invalid_formula", "Every expression parameter must be declared.");
        return new FormulaContent(expression, parameters.ToArray());
    }

    public static FormulaContent ValidateBindings(
        Guid formulaId,
        IReadOnlyDictionary<Guid, FormulaContent> formulas,
        IReadOnlyDictionary<string, FieldSource> bindings,
        TemplateData template,
        IReadOnlyDictionary<string, FieldSource>? unchangedBindings = null)
    {
        if (!formulas.TryGetValue(formulaId, out var formula))
            throw Error("invalid_formula", "The referenced formula is unavailable.");
        return ValidateBindings(formula, bindings, template, unchangedBindings);
    }

    public static FormulaContent ValidateBindings(
        FormulaContent formula,
        IReadOnlyDictionary<string, FieldSource> bindings,
        TemplateData template,
        IReadOnlyDictionary<string, FieldSource>? unchangedBindings = null)
    {
        var validFormula = Validate(formula.Expression, formula.Parameters, out var prepared);
        var declared = validFormula.Parameters.ToHashSet(StringComparer.Ordinal);
        var normalized = new Dictionary<string, FieldSource>(StringComparer.Ordinal);
        var unchanged = unchangedBindings is null
            ? null
            : new Dictionary<string, FieldSource>(StringComparer.Ordinal);
        if (unchanged is not null)
            foreach (var binding in unchangedBindings!)
                unchanged.TryAdd(binding.Key, binding.Value);
        foreach (var binding in bindings)
        {
            if (string.IsNullOrWhiteSpace(binding.Key) || !declared.Contains(binding.Key) ||
                binding.Value is null || !normalized.TryAdd(binding.Key, binding.Value))
                throw Error("invalid_binding", "Bindings must use unique declared formula parameter names and valid references.");
        }

        foreach (var name in prepared.ParameterNames)
            if (!normalized.ContainsKey(name))
                throw Error("invalid_binding", "Each used formula parameter requires a binding.");

        foreach (var binding in normalized)
        {
            if (!IsStructurallyValid(binding.Value))
                throw Error("invalid_reference", "A field reference has an invalid shape.");
            if (unchanged is not null &&
                unchanged.TryGetValue(binding.Key, out var previous) &&
                Equals(previous, binding.Value))
                continue;
            if (!Resolves(binding.Value, template))
                throw Error("invalid_reference", "A referenced field is not active in the proposed template.");
        }
        return validFormula;
    }

    public static void ValidateSkillTarget(FieldSource target, TemplateData template)
    {
        if (!IsStructurallyValid(target) || target.Kind == FieldSourceKind.Constant)
            throw Error("invalid_reference", "A skill target must reference a numeric field.");
        if (target.Kind == FieldSourceKind.Base)
        {
            if (template.BaseFields.All(field =>
                    !string.Equals(field.Key, target.FieldKey, StringComparison.Ordinal) ||
                    field.ValueType is not (SheetValueType.Integer or SheetValueType.Number)))
                throw Error("invalid_reference", "A skill target must reference a numeric field.");
            return;
        }
        if (template.VirtualFields.All(field =>
                !string.Equals(field.Key, target.FieldKey, StringComparison.Ordinal) ||
                !Enum.IsDefined(field.ResultType)))
            throw Error("invalid_reference", "A skill target must reference a numeric field.");
    }

    public static bool IsStructurallyValid(FieldSource? source) =>
        source is not null && Enum.IsDefined(source.Kind) &&
        (source.Kind is FieldSourceKind.Base or FieldSourceKind.Virtual
            ? !string.IsNullOrWhiteSpace(source.FieldKey) && source.Value is null
            : source.Kind == FieldSourceKind.Constant && source.FieldKey is null &&
              source.Value is { } value && double.IsFinite(value));

    private static bool Resolves(FieldSource source, TemplateData template) =>
        source.Kind switch
        {
            FieldSourceKind.Base => template.BaseFields.Any(field =>
                string.Equals(field.Key, source.FieldKey, StringComparison.Ordinal)),
            FieldSourceKind.Virtual => template.VirtualFields.Any(field =>
                string.Equals(field.Key, source.FieldKey, StringComparison.Ordinal)),
            FieldSourceKind.Constant => true,
            _ => false
        };

    private static SheetDomainException Error(string code, string message) => new(code, message);
}
