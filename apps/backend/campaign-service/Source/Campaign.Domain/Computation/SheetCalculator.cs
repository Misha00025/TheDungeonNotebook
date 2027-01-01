using System.Globalization;
using System.Text.Json;
using Tdn.Campaigns.Sheets;
using SheetValueType = Tdn.Campaigns.Sheets.ValueType;

namespace Tdn.Campaigns.Computation;

public static class SheetCalculator
{
    public static ComputationResult Calculate(
        IReadOnlyList<ResolvedBaseField> baseFields,
        IReadOnlyList<VirtualDefinition> virtualFields,
        IReadOnlyDictionary<Guid, FormulaContent> formulas,
        IReadOnlyList<AppliedModifier> appliedModifiers)
    {
        var baseValues = baseFields.ToDictionary(x => x.Key, ConvertBaseValue, StringComparer.Ordinal);
        var basesByKey = baseFields.ToDictionary(x => x.Key, StringComparer.Ordinal);
        var virtualByKey = virtualFields.ToDictionary(x => x.Key, StringComparer.Ordinal);
        var graph = new Dictionary<GraphKey, GraphState>();
        var baseKeys = baseFields.ToDictionary(x => x.Key, x => new GraphKey('B', x.Key), StringComparer.Ordinal);
        var finalKeys = virtualFields.ToDictionary(x => x.Key, x => new GraphKey('V', x.Key), StringComparer.Ordinal);
        var expressionKeys = virtualFields.ToDictionary(x => x.Key, x => new GraphKey('E', x.Key), StringComparer.Ordinal);
        var modifierKeys = new GraphKey[appliedModifiers.Count];
        var modifiersByTarget = new Dictionary<GraphKey, List<int>>();
        var modifierResults = new ModifierResult?[appliedModifiers.Count];

        foreach (var field in baseFields)
            graph.Add(baseKeys[field.Key], new GraphState('B', field));

        foreach (var field in virtualFields)
        {
            var raw = new GraphState('E', field);
            graph.Add(expressionKeys[field.Key], raw);
            graph.Add(finalKeys[field.Key], new GraphState('V', field));
            if (!formulas.TryGetValue(field.FormulaId, out var formula))
            {
                raw.Diagnostic = Diagnostic("missing_formula");
                continue;
            }
            PrepareExpression(raw, formula.Expression, formula.Parameters, field.Bindings,
                baseKeys, finalKeys);
        }

        for (var index = 0; index < appliedModifiers.Count; index++)
        {
            var modifier = appliedModifiers[index];
            var key = modifierKeys[index] = new GraphKey('M', index.ToString(CultureInfo.InvariantCulture), index);
            var state = new GraphState('M', modifier);
            graph.Add(key, state);
            if (modifier.Target is null || !FormulaRules.IsStructurallyValid(modifier.Target) ||
                modifier.Target.Kind == FieldSourceKind.Constant || !Enum.IsDefined(modifier.Operation))
            {
                state.Diagnostic = Diagnostic("invalid_reference");
                continue;
            }

            GraphKey target;
            if (modifier.Target.Kind == FieldSourceKind.Base)
            {
                if (!basesByKey.TryGetValue(modifier.Target.FieldKey!, out var baseTarget) ||
                    baseTarget.ValueType is not (SheetValueType.Integer or SheetValueType.Number))
                {
                    state.Diagnostic = Diagnostic("unknown_reference");
                    continue;
                }
                target = baseKeys[modifier.Target.FieldKey!];
            }
            else
            {
                if (!virtualByKey.ContainsKey(modifier.Target.FieldKey!))
                {
                    state.Diagnostic = Diagnostic("unknown_reference");
                    continue;
                }
                target = finalKeys[modifier.Target.FieldKey!];
            }
            if (!modifiersByTarget.TryGetValue(target, out var targetModifiers))
                modifiersByTarget[target] = targetModifiers = [];
            targetModifiers.Add(index);

            var formula = modifier.FormulaContent;
            if (formula is null || formula.Parameters is null)
            {
                state.Diagnostic = Diagnostic("missing_formula");
                continue;
            }
            if (modifier.Bindings is null)
            {
                state.Diagnostic = Diagnostic("missing_input");
                continue;
            }
            var declared = formula.Parameters.ToHashSet(StringComparer.Ordinal);
            foreach (var binding in modifier.Bindings)
            {
                if (!declared.Contains(binding.Key))
                {
                    state.Diagnostic = Diagnostic("unknown_parameter");
                    break;
                }
                if (!FormulaRules.IsStructurallyValid(binding.Value) ||
                    !TryResolveField(binding.Value, baseKeys, finalKeys, out _))
                {
                    state.Diagnostic = Diagnostic("unknown_reference");
                    break;
                }
            }
            if (state.Diagnostic is null)
                PrepareExpression(state, formula.Expression, formula.Parameters, modifier.Bindings,
                    baseKeys, finalKeys);
        }

        foreach (var field in virtualFields)
        {
            var key = finalKeys[field.Key];
            graph[key].Dependencies.Add(expressionKeys[field.Key]);
            if (modifiersByTarget.TryGetValue(key, out var indices))
                foreach (var index in indices) graph[key].Dependencies.Add(modifierKeys[index]);
        }
        foreach (var field in baseFields)
            if (modifiersByTarget.TryGetValue(baseKeys[field.Key], out var indices))
                foreach (var index in indices) graph[baseKeys[field.Key]].Dependencies.Add(modifierKeys[index]);

        MarkGraphCycles(graph);
        var cache = new Dictionary<GraphKey, object?>();
        var evaluating = new HashSet<GraphKey>();
        object? Evaluate(GraphKey key)
        {
            if (cache.TryGetValue(key, out var cached)) return cached;
            if (!graph.TryGetValue(key, out var state)) throw new CalculationFailure("unknown_reference");
            if (state.Diagnostic is not null) throw new CalculationFailure(state.Diagnostic.Code);
            if (!evaluating.Add(key)) throw new CalculationFailure("cycle");
            try
            {
                object? value = state.Kind switch
                {
                    'B' => EvaluateTarget(key, baseValues[state.BaseField!.Key], state.BaseField.ValueType, null),
                    'E' => EvaluateExpression(state, parameter => ResolveReference(state, parameter)),
                    'V' => EvaluateVirtual(state),
                    'M' => EvaluateModifier(state, key),
                    _ => throw new CalculationFailure("unknown_reference")
                };
                cache[key] = value;
                return value;
            }
            catch (CalculationFailure failure)
            {
                if (state.Kind == 'M')
                    modifierResults[key.Ordinal] = ToModifierResult(state.Modifier!, null, Diagnostic(failure.Code));
                throw;
            }
            catch
            {
                if (state.Kind == 'M')
                    modifierResults[key.Ordinal] = ToModifierResult(state.Modifier!, null, Diagnostic("arithmetic_error"));
                throw new CalculationFailure("arithmetic_error");
            }
            finally { evaluating.Remove(key); }
        }

        object? EvaluateVirtual(GraphState state)
        {
            var field = state.VirtualField!;
            object? original;
            try { original = Evaluate(expressionKeys[field.Key]); }
            catch (CalculationFailure failure)
            {
                SetUnappliedTargetModifiers(finalKeys[field.Key], failure.Code);
                throw;
            }
            return EvaluateTarget(finalKeys[field.Key], original, null, field.ResultType);
        }

        object EvaluateModifier(GraphState state, GraphKey key)
        {
            var raw = EvaluateExpression(state, parameter => ResolveReference(state, parameter));
            var value = ToModifierValue(raw);
            modifierResults[key.Ordinal] = ToModifierResult(state.Modifier!, value, null);
            return value;
        }

        object? ResolveReference(GraphState state, string parameter)
        {
            if (state.Bindings is null || !state.Bindings.TryGetValue(parameter, out var reference))
                throw new CalculationFailure("missing_input");
            if (!FormulaRules.IsStructurallyValid(reference))
                throw new CalculationFailure("invalid_reference");
            if (reference.Kind == FieldSourceKind.Constant) return reference.Value!.Value;
            if (!TryResolveField(reference, baseKeys, finalKeys, out var key))
                throw new CalculationFailure("unknown_reference");
            try { return Evaluate(key); }
            catch (CalculationFailure) { throw new CalculationFailure("dependency_error"); }
        }

        object? EvaluateTarget(GraphKey target, object? original, SheetValueType? baseType, NumericResultType? virtualType)
        {
            if (!modifiersByTarget.TryGetValue(target, out var indices) || indices.Count == 0)
                return baseType is null ? NormalizeResult(original, virtualType!.Value) : original;
            var successes = new List<int>();
            var additions = 0d;
            var multipliers = 1d;
            foreach (var index in indices)
            {
                try
                {
                    var value = Convert.ToDouble(Evaluate(modifierKeys[index]), CultureInfo.InvariantCulture);
                    if (!double.IsFinite(value)) throw new CalculationFailure("arithmetic_error");
                    successes.Add(index);
                    if (appliedModifiers[index].Operation == SkillModifierOperation.Add) additions += value;
                    else multipliers *= value;
                }
                catch (CalculationFailure) { }
            }
            if (successes.Count == 0)
                return baseType is null ? NormalizeResult(original, virtualType!.Value) : original;
            try
            {
                var combined = (ToModifierValue(original) + additions) * multipliers;
                if (!double.IsFinite(combined)) throw new CalculationFailure("arithmetic_error");
                return baseType is { } type ? NormalizeBaseResult(combined, type) : NormalizeResult(combined, virtualType!.Value);
            }
            catch (CalculationFailure failure)
            {
                foreach (var index in successes)
                    modifierResults[index] = ToModifierResult(appliedModifiers[index], null, Diagnostic(failure.Code));
                if (baseType is not null) return original;
                throw;
            }
        }

        void SetUnappliedTargetModifiers(GraphKey target, string code)
        {
            if (!modifiersByTarget.TryGetValue(target, out var indices)) return;
            foreach (var index in indices)
                if (modifierResults[index] is null)
                    modifierResults[index] = ToModifierResult(appliedModifiers[index], null,
                        graph[modifierKeys[index]].Diagnostic ?? Diagnostic(code));
        }

        var outputBases = new ResolvedBaseField[baseFields.Count];
        for (var index = 0; index < baseFields.Count; index++)
        {
            var field = baseFields[index];
            var value = baseValues[field.Key];
            try { value = Evaluate(baseKeys[field.Key]); }
            catch (CalculationFailure) { }
            outputBases[index] = value is null || ReferenceEquals(value, baseValues[field.Key])
                ? field
                : field with { EffectiveValue = JsonSerializer.SerializeToElement(value) };
        }

        var outputVirtuals = new VirtualResult[virtualFields.Count];
        for (var index = 0; index < virtualFields.Count; index++)
        {
            var field = virtualFields[index];
            try { outputVirtuals[index] = ToResult(field, Evaluate(finalKeys[field.Key]), null); }
            catch (CalculationFailure failure) { outputVirtuals[index] = ToResult(field, null, Diagnostic(failure.Code)); }
        }
        for (var index = 0; index < appliedModifiers.Count; index++)
            modifierResults[index] ??= ToModifierResult(appliedModifiers[index], null,
                graph[modifierKeys[index]].Diagnostic ?? Diagnostic("dependency_error"));

        return new ComputationResult(outputBases, outputVirtuals, modifierResults.Select(x => x!).ToArray());
    }

    private static void PrepareExpression(
        GraphState state,
        string expression,
        string[] parameters,
        Dictionary<string, FieldSource> bindings,
        Dictionary<string, GraphKey> baseKeys,
        Dictionary<string, GraphKey> finalKeys)
    {
        if (parameters is null) { state.Diagnostic = Diagnostic("syntax_error"); return; }
        if (bindings is null) { state.Diagnostic = Diagnostic("missing_input"); return; }
        try { state.Prepared = ExpressionAdapter.Prepare(expression); }
        catch (OperationCanceledException) { throw; }
        catch { state.Diagnostic = Diagnostic("syntax_error"); return; }
        state.Bindings = bindings;
        var declared = parameters.ToHashSet(StringComparer.Ordinal);
        foreach (var parameter in state.Prepared.ParameterNames)
        {
            if (!declared.Contains(parameter)) { state.Diagnostic = Diagnostic("unknown_parameter"); break; }
            if (!bindings.TryGetValue(parameter, out var reference)) { state.Diagnostic = Diagnostic("missing_input"); break; }
            if (!FormulaRules.IsStructurallyValid(reference) ||
                !TryResolveField(reference, baseKeys, finalKeys, out var dependency))
            {
                state.Diagnostic = Diagnostic("unknown_reference");
                break;
            }
            if (reference.Kind != FieldSourceKind.Constant)
                state.Dependencies.Add(dependency);
        }
    }

    private static bool TryResolveField(
        FieldSource reference,
        Dictionary<string, GraphKey> baseKeys,
        Dictionary<string, GraphKey> finalKeys,
        out GraphKey key)
    {
        if (reference.Kind == FieldSourceKind.Base)
            return baseKeys.TryGetValue(reference.FieldKey!, out key);
        if (reference.Kind == FieldSourceKind.Virtual)
            return finalKeys.TryGetValue(reference.FieldKey!, out key);
        key = default;
        return reference.Kind == FieldSourceKind.Constant;
    }

    private static object? ConvertBaseValue(ResolvedBaseField field)
    {
        var value = field.EffectiveValue;
        return field.ValueType switch
        {
            SheetValueType.Integer when FieldValues.TryInteger(value, out var integer) => integer,
            SheetValueType.Number when FieldValues.TryNumber(value, out var number) => number,
            SheetValueType.String or SheetValueType.SingleChoice when value.ValueKind == JsonValueKind.String => value.GetString(),
            SheetValueType.Boolean when value.ValueKind is JsonValueKind.True or JsonValueKind.False => value.GetBoolean(),
            SheetValueType.MultiChoice when value.ValueKind == JsonValueKind.Array => value.EnumerateArray().Select(x => x.GetString() ?? string.Empty).ToArray(),
            _ => null
        };
    }

    private static object NormalizeBaseResult(double value, SheetValueType type)
    {
        if (!double.IsFinite(value)) throw new CalculationFailure("arithmetic_error");
        if (type == SheetValueType.Number) return value;
        var rounded = Math.Round(value, MidpointRounding.AwayFromZero);
        if (rounded < -9223372036854775808d || rounded >= 9223372036854775808d)
            throw new CalculationFailure("arithmetic_error");
        return checked((long)rounded);
    }

    private static double ToModifierValue(object? value)
    {
        if (value is not (long or double or float or decimal or int or short or byte or uint or ulong))
            throw new CalculationFailure("type_error");
        var number = Convert.ToDouble(value, CultureInfo.InvariantCulture);
        if (!double.IsFinite(number)) throw new CalculationFailure("arithmetic_error");
        return number;
    }

    private static object NormalizeResult(object? value, NumericResultType type)
    {
        if (value is long integer)
        {
            if (type == NumericResultType.Integer) return integer;
            return (double)integer;
        }
        if (value is not (double or float or decimal or int or short or byte or uint or ulong))
            throw new CalculationFailure("type_error");
        var number = Convert.ToDouble(value, CultureInfo.InvariantCulture);
        if (!double.IsFinite(number)) throw new CalculationFailure("arithmetic_error");
        if (type == NumericResultType.Number) return number;
        var rounded = Math.Round(number, MidpointRounding.AwayFromZero);
        if (rounded < -9223372036854775808d || rounded >= 9223372036854775808d)
            throw new CalculationFailure("arithmetic_error");
        return checked((long)rounded);
    }

    private static object? EvaluateExpression(GraphState state, Func<string, object?> resolve)
    {
        CalculationFailure? resolverFailure = null;
        try
        {
            return state.Prepared!.Evaluate(parameter =>
            {
                try { return resolve(parameter); }
                catch (CalculationFailure failure)
                {
                    resolverFailure = failure;
                    throw;
                }
            });
        }
        catch (CalculationFailure) { throw; }
        catch (Exception) when (resolverFailure is not null) { throw resolverFailure; }
        catch { throw new CalculationFailure("arithmetic_error"); }
    }

    private static ModifierResult ToModifierResult(AppliedModifier modifier, double? value, CalculationDiagnostic? diagnostic) =>
        new(modifier.SourceKind, modifier.SourceId, modifier.Target, modifier.Operation, value, diagnostic);

    private static VirtualResult ToResult(VirtualDefinition field, object? value, CalculationDiagnostic? diagnostic) =>
        new(field.Key, field.Title, field.Description, field.ResultType, value, diagnostic);

    private static void MarkGraphCycles(Dictionary<GraphKey, GraphState> graph)
    {
        var index = 0;
        var stack = new Stack<GraphKey>();
        var indices = new Dictionary<GraphKey, int>();
        var low = new Dictionary<GraphKey, int>();
        var onStack = new HashSet<GraphKey>();
        void Visit(GraphKey key)
        {
            indices[key] = low[key] = index++;
            stack.Push(key);
            onStack.Add(key);
            foreach (var next in graph[key].Dependencies)
            {
                if (!graph.TryGetValue(next, out var dependency) || dependency.Diagnostic is not null) continue;
                if (!indices.ContainsKey(next)) { Visit(next); low[key] = Math.Min(low[key], low[next]); }
                else if (onStack.Contains(next)) low[key] = Math.Min(low[key], indices[next]);
            }
            if (low[key] != indices[key]) return;
            var component = new List<GraphKey>();
            GraphKey current;
            do { current = stack.Pop(); onStack.Remove(current); component.Add(current); } while (current != key);
            if (component.Count > 1 || graph[key].Dependencies.Contains(key))
                foreach (var member in component) graph[member].Diagnostic = Diagnostic("cycle");
        }
        foreach (var key in graph.Keys.ToArray())
            if (!indices.ContainsKey(key) && graph[key].Diagnostic is null) Visit(key);
    }

    private static CalculationDiagnostic Diagnostic(string code) =>
        new(code, Messages.GetValueOrDefault(code, "Calculation failed."));

    private static readonly Dictionary<string, string> Messages = new()
    {
        ["missing_formula"] = "Formula is unavailable.", ["syntax_error"] = "Formula syntax is invalid.",
        ["type_error"] = "Formula result has an incompatible type.", ["arithmetic_error"] = "Formula arithmetic failed.",
        ["dependency_error"] = "A required calculation failed.", ["unknown_reference"] = "A referenced field is unavailable.",
        ["missing_input"] = "A required input is not bound.", ["unknown_parameter"] = "Formula uses an undeclared parameter.",
        ["cycle"] = "Formula dependencies contain a cycle.", ["invalid_reference"] = "Field references are invalid."
    };

    private sealed class CalculationFailure(string code) : Exception
    {
        public string Code { get; } = code;
    }

    private readonly record struct GraphKey(char Kind, string Name, int Ordinal = 0);

    private sealed class GraphState
    {
        public GraphState(char kind, ResolvedBaseField field) { Kind = kind; BaseField = field; }
        public GraphState(char kind, VirtualDefinition field) { Kind = kind; VirtualField = field; }
        public GraphState(char kind, AppliedModifier modifier) { Kind = kind; Modifier = modifier; }
        public char Kind { get; }
        public ResolvedBaseField? BaseField { get; }
        public VirtualDefinition? VirtualField { get; }
        public AppliedModifier? Modifier { get; }
        public PreparedExpression? Prepared { get; set; }
        public Dictionary<string, FieldSource>? Bindings { get; set; }
        public CalculationDiagnostic? Diagnostic { get; set; }
        public HashSet<GraphKey> Dependencies { get; } = [];
    }
}
