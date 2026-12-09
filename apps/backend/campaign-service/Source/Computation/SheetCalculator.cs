using System.Globalization;
using System.Text.Json;
using Tdn.Campaigns.Sheets;
using SheetValueType = Tdn.Campaigns.Sheets.ValueType;

namespace Tdn.Campaigns.Computation;

public static class SheetCalculator
{
    public static ComputationResult Calculate(
        IReadOnlyList<EffectiveBaseField> baseFields,
        IReadOnlyList<VirtualField> templateVirtualFields,
        IReadOnlyList<VirtualField> customVirtualFields,
        IReadOnlyList<VirtualFormulaOverride> overrides,
        IReadOnlyDictionary<Guid, FormulaInput> formulas)
    {
        var bases = baseFields.ToDictionary(x => x.Id, ConvertBaseValue);
        var nodes = templateVirtualFields.Concat(customVirtualFields).ToArray();
        var byId = nodes.ToDictionary(x => x.Id);
        var templateIds = templateVirtualFields.Select(x => x.Id).ToHashSet();
        var overrideMap = overrides.Where(x => templateIds.Contains(x.VirtualFieldId)).GroupBy(x => x.VirtualFieldId).ToDictionary(x => x.Key, x => x.Last().Expression);
        var states = new Dictionary<Guid, NodeState>();

        foreach (var node in nodes)
        {
            if (!formulas.TryGetValue(node.FormulaId, out var formulaInput))
            {
                states[node.Id] = NodeState.Failed("missing_formula");
                continue;
            }
            var expressionText = overrideMap.TryGetValue(node.Id, out var replacement)
                ? replacement
                : formulaInput.Data.Expression;
            try
            {
                var prepared = ExpressionAdapter.Prepare(expressionText);
                states[node.Id] = NodeState.Ready(prepared, formulaInput.Data.Parameters.ToHashSet(StringComparer.Ordinal));
            }
            catch (OperationCanceledException) { throw; }
            catch
            {
                states[node.Id] = NodeState.Failed("syntax_error");
            }
        }

        foreach (var node in nodes)
        {
            if (!states.TryGetValue(node.Id, out var state) || state.Diagnostic is not null)
                continue;
            var deps = new HashSet<Guid>();
            string? diagnostic = null;
            foreach (var parameter in state.Prepared!.ParameterNames)
            {
                if (!state.Declared!.Contains(parameter))
                {
                    diagnostic = "unknown_parameter";
                    break;
                }
                if (!node.Bindings.TryGetValue(parameter, out var reference))
                {
                    diagnostic = "missing_input";
                    break;
                }
                if (!IsValidBinding(reference))
                {
                    diagnostic = "unknown_reference";
                    break;
                }
                if (reference.Kind == FieldSourceKind.Constant)
                {
                    continue;
                }
                if (reference.Kind == FieldSourceKind.Base)
                {
                    if (!bases.ContainsKey(reference.FieldId))
                    {
                        diagnostic = "unknown_reference";
                        break;
                    }
                }
                else
                {
                    if (!byId.ContainsKey(reference.FieldId) || templateIds.Contains(node.Id) && !templateIds.Contains(reference.FieldId))
                    {
                        diagnostic = "unknown_reference";
                        break;
                    }
                    deps.Add(reference.FieldId);
                }
            }
            states[node.Id] = state with { Dependencies = deps, Diagnostic = diagnostic is null ? null : Diagnostic(diagnostic) };
        }

        MarkCycles(nodes, states);
        var values = new Dictionary<Guid, object?>();
        var evaluating = new HashSet<Guid>();
        object? Resolve(Guid id)
        {
            if (values.TryGetValue(id, out var cached)) return cached;
            if (!states.TryGetValue(id, out var state) || state.Diagnostic is not null)
                throw new CalculationFailure("dependency_error");
            if (!evaluating.Add(id)) throw new CalculationFailure("dependency_error");
            var node = byId[id];
            CalculationFailure? resolverFailure = null;
            try
            {
                var result = state.Prepared!.Evaluate(parameter =>
                {
                    if (!node.Bindings.TryGetValue(parameter, out var reference)) throw new CalculationFailure("missing_input");
                    if (!IsValidBinding(reference)) throw new CalculationFailure("unknown_reference");
                    if (reference.Kind == FieldSourceKind.Constant)
                        return reference.Value!.Value;
                    if (reference.Kind == FieldSourceKind.Base) return bases.TryGetValue(reference.FieldId, out var value) ? value : throw new CalculationFailure("unknown_reference");
                    if (!byId.ContainsKey(reference.FieldId)) throw new CalculationFailure("unknown_reference");
                    try { return Resolve(reference.FieldId); }
                    catch (CalculationFailure)
                    {
                        resolverFailure = new CalculationFailure("dependency_error");
                        throw resolverFailure;
                    }
                });
                var normalized = NormalizeResult(result, node.ResultType);
                values[id] = normalized;
                return normalized;
            }
            catch (CalculationFailure) { throw; }
            catch (Exception) when (resolverFailure is not null) { throw resolverFailure!; }
            catch (Exception) { throw new CalculationFailure("arithmetic_error"); }
            finally { evaluating.Remove(id); }
        }

        var results = new List<VirtualResult>(nodes.Length);
        foreach (var node in nodes)
        {
            var state = states[node.Id];
            if (state.Diagnostic is not null)
            {
                results.Add(ToResult(node, null, state.Diagnostic));
                continue;
            }
            try { results.Add(ToResult(node, Resolve(node.Id), null)); }
            catch (CalculationFailure failure) { results.Add(ToResult(node, null, Diagnostic(failure.Code))); }
        }
        return new ComputationResult(results, formulas.Values.Select(x => new FormulaRevision(x.Id, x.ContentRevision)).ToArray());
    }

    public static ComputationResult Calculate(
        IReadOnlyList<EffectiveBaseField> baseFields,
        IReadOnlyList<VirtualField> templateVirtualFields,
        IReadOnlyList<VirtualField> customVirtualFields,
        IReadOnlyList<VirtualFormulaOverride> overrides,
        IReadOnlyDictionary<Guid, FormulaInput> formulas,
        IReadOnlyList<AppliedModifier> appliedModifiers)
    {
        if (appliedModifiers.Count == 0)
        {
            var ordinary = Calculate(baseFields, templateVirtualFields, customVirtualFields, overrides, formulas);
            return ordinary with { BaseFields = baseFields.ToArray() };
        }

        var baseValues = baseFields.ToDictionary(x => x.Id, ConvertBaseValue);
        var baseById = baseFields.ToDictionary(x => x.Id);
        var virtuals = templateVirtualFields.Concat(customVirtualFields).ToArray();
        var templateIds = templateVirtualFields.Select(x => x.Id).ToHashSet();
        var overrideMap = overrides.Where(x => templateIds.Contains(x.VirtualFieldId))
            .GroupBy(x => x.VirtualFieldId).ToDictionary(x => x.Key, x => x.Last().Expression);
        var graph = new Dictionary<GraphKey, GraphState>();
        var baseKeys = baseFields.ToDictionary(x => x.Id, x => new GraphKey('B', x.Id));
        var finalKeys = virtuals.ToDictionary(x => x.Id, x => new GraphKey('V', x.Id));
        var rawKeys = virtuals.ToDictionary(x => x.Id, x => new GraphKey('R', x.Id));
        var modifierKeys = new GraphKey[appliedModifiers.Count];
        var modifiersByTarget = new Dictionary<GraphKey, List<int>>();
        var modifierResults = new ModifierResult?[appliedModifiers.Count];

        foreach (var field in baseFields)
            graph.Add(baseKeys[field.Id], new GraphState('B', field));

        foreach (var field in virtuals)
        {
            graph.Add(rawKeys[field.Id], new GraphState('R', field));
            graph.Add(finalKeys[field.Id], new GraphState('V', field));
            if (!formulas.TryGetValue(field.FormulaId, out var formula))
            {
                graph[rawKeys[field.Id]].Diagnostic = Diagnostic("missing_formula");
                continue;
            }
            var expression = overrideMap.TryGetValue(field.Id, out var replacement) ? replacement : formula.Data.Expression;
            PrepareGraphExpression(graph[rawKeys[field.Id]], expression, formula.Data.Parameters, field.Bindings,
                templateIds.Contains(field.Id), baseKeys, finalKeys, templateIds, false);
        }

        for (var index = 0; index < appliedModifiers.Count; index++)
        {
            var modifier = appliedModifiers[index];
            var key = modifierKeys[index] = new GraphKey('M', modifier.Id, index);
            var state = new GraphState('M', modifier);
            graph.Add(key, state);
            if (modifier.Target is null || !IsValidTarget(modifier.Target) || !Enum.IsDefined(modifier.Operation))
            {
                state.Diagnostic = Diagnostic("invalid_reference");
                continue;
            }
            GraphKey target;
            if (modifier.Target.Kind == FieldSourceKind.Base)
            {
                if (!baseById.TryGetValue(modifier.Target.FieldId, out var baseTarget) ||
                    baseTarget.ValueType is not (SheetValueType.Integer or SheetValueType.Number))
                {
                    state.Diagnostic = Diagnostic("unknown_reference");
                    continue;
                }
                target = baseKeys[modifier.Target.FieldId];
            }
            else
            {
                if (!templateIds.Contains(modifier.Target.FieldId))
                {
                    state.Diagnostic = Diagnostic("unknown_reference");
                    continue;
                }
                target = finalKeys[modifier.Target.FieldId];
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
            var declaredParameters = formula.Parameters.ToHashSet(StringComparer.Ordinal);
            foreach (var binding in modifier.Bindings)
            {
                if (!declaredParameters.Contains(binding.Key))
                {
                    state.Diagnostic = Diagnostic("unknown_parameter");
                    break;
                }
                if (!IsValidBinding(binding.Value))
                {
                    state.Diagnostic = Diagnostic("unknown_reference");
                    break;
                }
                if (!TryResolveFieldKey(binding.Value, baseKeys, finalKeys, templateIds, false, true, out _))
                {
                    state.Diagnostic = Diagnostic("unknown_reference");
                    break;
                }
            }
            if (state.Diagnostic is not null) continue;
            PrepareGraphExpression(state, formula.Expression, formula.Parameters, modifier.Bindings,
                false, baseKeys, finalKeys, templateIds, true);
        }

        foreach (var field in virtuals)
        {
            var finalState = graph[finalKeys[field.Id]];
            finalState.Dependencies.Add(rawKeys[field.Id]);
            if (modifiersByTarget.TryGetValue(finalKeys[field.Id], out var modifiers))
                foreach (var index in modifiers) finalState.Dependencies.Add(modifierKeys[index]);
        }
        foreach (var pair in baseKeys)
            if (modifiersByTarget.TryGetValue(pair.Value, out var modifiers))
                foreach (var index in modifiers) graph[pair.Value].Dependencies.Add(modifierKeys[index]);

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
                object? value;
                switch (state.Kind)
                {
                    case 'B':
                        value = EvaluateTarget(key, baseValues[state.BaseField!.Id], state.BaseField.ValueType, NumericResultType.Number);
                        break;
                    case 'R':
                        value = EvaluateExpression(state, parameter => ResolveReference(state, parameter));
                        break;
                    case 'V':
                    {
                        object? original;
                        try { original = Evaluate(rawKeys[state.VirtualField!.Id]); }
                        catch (CalculationFailure failure)
                        {
                            SetUnappliedTargetModifiers(key, failure.Code);
                            throw;
                        }
                        value = EvaluateTarget(key, original, null, state.VirtualField!.ResultType);
                        break;
                    }
                    case 'M':
                    {
                        var raw = EvaluateExpression(state, parameter => ResolveReference(state, parameter));
                        value = ToModifierValue(raw);
                        modifierResults[key.Ordinal] = ToModifierResult(state.Modifier!, (double)value, null);
                        break;
                    }
                    default:
                        throw new CalculationFailure("unknown_reference");
                }
                cache[key] = value;
                return value;
            }
            catch (CalculationFailure failure)
            {
                if (state.Kind == 'M')
                    modifierResults[key.Ordinal] = ToModifierResult(state.Modifier!, null, Diagnostic(failure.Code));
                throw;
            }
            catch (Exception)
            {
                if (state.Kind == 'M')
                    modifierResults[key.Ordinal] = ToModifierResult(state.Modifier!, null, Diagnostic("arithmetic_error"));
                throw new CalculationFailure("arithmetic_error");
            }
            finally { evaluating.Remove(key); }
        }

        object? ResolveReference(GraphState state, string parameter)
        {
            if (!state.Bindings!.TryGetValue(parameter, out var reference))
                throw new CalculationFailure("missing_input");
            if (!IsValidBinding(reference)) throw new CalculationFailure("unknown_reference");
            if (reference.Kind == FieldSourceKind.Constant)
                return reference.Value!.Value;
            if (!TryResolveFieldKey(reference, baseKeys, finalKeys, templateIds, state.Kind == 'R' && !templateIds.Contains(state.VirtualField!.Id), state.Kind == 'M', out var key))
                throw new CalculationFailure("unknown_reference");
            try { return Evaluate(key); }
            catch (CalculationFailure) { throw new CalculationFailure("dependency_error"); }
        }

        object? EvaluateTarget(GraphKey target, object? original, SheetValueType? baseType, NumericResultType virtualType)
        {
            if (!modifiersByTarget.TryGetValue(target, out var indices) || indices.Count == 0)
                return baseType is null ? NormalizeResult(original, virtualType) : original;
            var successes = new List<(int Index, double Value)>();
            var additions = 0d;
            var multipliers = 1d;
            foreach (var index in indices)
            {
                try
                {
                    var value = Convert.ToDouble(Evaluate(modifierKeys[index]), CultureInfo.InvariantCulture);
                    if (!double.IsFinite(value)) throw new CalculationFailure("arithmetic_error");
                    successes.Add((index, value));
                    if (appliedModifiers[index].Operation == SkillModifierOperation.Add) additions += value;
                    else multipliers *= value;
                    if (!double.IsFinite(additions) || !double.IsFinite(multipliers))
                        throw new CalculationFailure("arithmetic_error");
                }
                catch (CalculationFailure) { }
            }
            if (successes.Count == 0)
                return baseType is null ? NormalizeResult(original, virtualType) : original;
            try
            {
                var start = ToModifierValue(original);
                var combined = (start + additions) * multipliers;
                if (!double.IsFinite(combined)) throw new CalculationFailure("arithmetic_error");
                var normalized = baseType is { } type
                    ? NormalizeBaseResult(combined, type)
                    : NormalizeResult(combined, virtualType);
                return normalized;
            }
            catch (CalculationFailure failure)
            {
                foreach (var (index, _) in successes)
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

        var outputBases = new EffectiveBaseField[baseFields.Count];
        for (var index = 0; index < baseFields.Count; index++)
        {
            var field = baseFields[index];
            var value = baseValues[field.Id];
            try { value = Evaluate(baseKeys[field.Id]); }
            catch (CalculationFailure) { }
            outputBases[index] = value is null || ReferenceEquals(value, baseValues[field.Id])
                ? field
                : field with { EffectiveValue = JsonSerializer.SerializeToElement(value) };
        }

        var results = new List<VirtualResult>(virtuals.Length);
        foreach (var field in virtuals)
        {
            try { results.Add(ToResult(field, Evaluate(finalKeys[field.Id]), null)); }
            catch (CalculationFailure failure) { results.Add(ToResult(field, null, Diagnostic(failure.Code))); }
        }
        for (var index = 0; index < appliedModifiers.Count; index++)
        {
            if (modifierResults[index] is not null) continue;
            var state = graph[modifierKeys[index]];
            modifierResults[index] = ToModifierResult(appliedModifiers[index], null,
                state.Diagnostic ?? Diagnostic("dependency_error"));
        }
        return new ComputationResult(results, formulas.Values.Select(x => new FormulaRevision(x.Id, x.ContentRevision)).ToArray())
        {
            BaseFields = outputBases,
            ModifierResults = modifierResults.Select(x => x!).ToArray()
        };

        object? EvaluateExpression(GraphState state, Func<string, object?> resolve)
        {
            try { return state.Prepared!.Evaluate(resolve); }
            catch (CalculationFailure) { throw; }
            catch (Exception) { throw new CalculationFailure("arithmetic_error"); }
        }
    }

    private static void PrepareGraphExpression(
        GraphState state,
        string expression,
        string[] parameters,
        Dictionary<string, FieldReference> bindings,
        bool isCustomVirtual,
        Dictionary<Guid, GraphKey> baseKeys,
        Dictionary<Guid, GraphKey> finalKeys,
        HashSet<Guid> templateIds,
        bool modifier)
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
            if (!IsValidBinding(reference) ||
                !TryResolveFieldKey(reference, baseKeys, finalKeys, templateIds, isCustomVirtual, modifier, out var dependency))
            {
                state.Diagnostic = Diagnostic("unknown_reference");
                break;
            }
            if (reference.Kind == FieldSourceKind.Constant) continue;
            state.Dependencies.Add(dependency);
        }
    }

    private static bool TryResolveFieldKey(
        FieldReference? reference,
        Dictionary<Guid, GraphKey> baseKeys,
        Dictionary<Guid, GraphKey> finalKeys,
        HashSet<Guid> templateIds,
        bool allowCustomVirtuals,
        bool modifier,
        out GraphKey key)
    {
        if (reference is null || !IsValidBinding(reference))
        {
            key = default;
            return false;
        }
        if (reference.Kind == FieldSourceKind.Constant)
        {
            key = default;
            return true;
        }
        if (reference.Kind == FieldSourceKind.Base)
            return baseKeys.TryGetValue(reference.FieldId, out key);
        if (finalKeys.TryGetValue(reference.FieldId, out key) &&
            (allowCustomVirtuals || templateIds.Contains(reference.FieldId)) &&
            (!modifier || templateIds.Contains(reference.FieldId)))
            return true;
        key = default;
        return false;
    }

    private static bool IsValidBinding(FieldReference? reference) =>
        reference is not null && Enum.IsDefined(reference.Kind) &&
        (reference.Kind == FieldSourceKind.Constant
            ? !reference.FieldIdSpecified && reference.FieldId == Guid.Empty && reference.ValueSpecified &&
              reference.Value is { } value && double.IsFinite(value)
            : (reference.Kind is FieldSourceKind.Base or FieldSourceKind.Virtual) &&
              reference.FieldIdSpecified && reference.FieldId != Guid.Empty && !reference.ValueSpecified);

    private static bool IsValidTarget(FieldReference reference) =>
        (reference.Kind is FieldSourceKind.Base or FieldSourceKind.Virtual) &&
        reference.FieldIdSpecified && reference.FieldId != Guid.Empty && !reference.ValueSpecified;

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

    private static ModifierResult ToModifierResult(AppliedModifier modifier, double? value, CalculationDiagnostic? diagnostic) =>
        new(modifier.SourceKind, modifier.SourceId, modifier.Target, modifier.Operation, value, diagnostic);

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

    private static void MarkCycles(VirtualField[] nodes, Dictionary<Guid, NodeState> states)
    {
        var index = 0;
        var stack = new Stack<Guid>();
        var indices = new Dictionary<Guid, int>();
        var low = new Dictionary<Guid, int>();
        var onStack = new HashSet<Guid>();
        void Visit(Guid id)
        {
            indices[id] = low[id] = index++;
            stack.Push(id); onStack.Add(id);
            foreach (var next in states[id].Dependencies ?? [])
            {
                if (!indices.ContainsKey(next)) { Visit(next); low[id] = Math.Min(low[id], low[next]); }
                else if (onStack.Contains(next)) low[id] = Math.Min(low[id], indices[next]);
            }
            if (low[id] != indices[id]) return;
            var component = new List<Guid>();
            Guid current;
            do { current = stack.Pop(); onStack.Remove(current); component.Add(current); } while (current != id);
            if (component.Count > 1 || states[id].Dependencies?.Contains(id) == true)
                foreach (var member in component) states[member] = states[member] with { Diagnostic = Diagnostic("cycle") };
        }
        foreach (var node in nodes)
            if (!indices.ContainsKey(node.Id) && states[node.Id].Diagnostic is null) Visit(node.Id);
    }

    private static object? ConvertBaseValue(EffectiveBaseField field)
    {
        var value = field.EffectiveValue;
        return field.ValueType switch
        {
            SheetValueType.Integer when value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var integer) => integer,
            SheetValueType.Integer when value.ValueKind == JsonValueKind.Number && value.TryGetDecimal(out var decimalInteger) && decimal.Truncate(decimalInteger) == decimalInteger && decimalInteger >= long.MinValue && decimalInteger <= long.MaxValue => decimal.ToInt64(decimalInteger),
            SheetValueType.Number when value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out var number) && double.IsFinite(number) => number,
            SheetValueType.String or SheetValueType.SingleChoice when value.ValueKind == JsonValueKind.String => value.GetString(),
            SheetValueType.Boolean when value.ValueKind is JsonValueKind.True or JsonValueKind.False => value.GetBoolean(),
            SheetValueType.MultiChoice when value.ValueKind == JsonValueKind.Array => value.EnumerateArray().Select(x => x.GetString() ?? string.Empty).ToArray(),
            _ => null
        };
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

    private static VirtualResult ToResult(VirtualField node, object? value, CalculationDiagnostic? diagnostic) =>
        new(node.Id, node.Key, node.Title, node.Description, node.ResultType, value, diagnostic);
    private static CalculationDiagnostic Diagnostic(string code) => new(code, Messages.GetValueOrDefault(code, "Calculation failed."));
    private static readonly Dictionary<string, string> Messages = new()
    {
        ["missing_formula"] = "Formula is unavailable.", ["syntax_error"] = "Formula syntax is invalid.",
        ["type_error"] = "Formula result has an incompatible type.", ["arithmetic_error"] = "Formula arithmetic failed.",
        ["dependency_error"] = "A required calculation failed.", ["unknown_reference"] = "A referenced field is unavailable.",
        ["missing_input"] = "A required input is not bound.", ["unknown_parameter"] = "Formula uses an undeclared parameter.",
        ["cycle"] = "Formula dependencies contain a cycle.", ["invalid_reference"] = "Field references are invalid."
    };

    private sealed record NodeState(PreparedExpression? Prepared, HashSet<string>? Declared, HashSet<Guid>? Dependencies, CalculationDiagnostic? Diagnostic)
    {
        public static NodeState Ready(PreparedExpression expression, HashSet<string> declared) => new(expression, declared, [], null);
        public static NodeState Failed(string code) => new(null, null, null, SheetCalculator.Diagnostic(code));
    }

    private sealed class CalculationFailure(string code) : Exception
    {
        public string Code { get; } = code;
    }

    private readonly record struct GraphKey(char Kind, Guid Id, int Ordinal = 0);

    private sealed class GraphState
    {
        public GraphState(char kind, EffectiveBaseField field) { Kind = kind; BaseField = field; }
        public GraphState(char kind, VirtualField field) { Kind = kind; VirtualField = field; }
        public GraphState(char kind, AppliedModifier modifier) { Kind = kind; Modifier = modifier; }

        public char Kind { get; }
        public EffectiveBaseField? BaseField { get; }
        public VirtualField? VirtualField { get; }
        public AppliedModifier? Modifier { get; }
        public PreparedExpression? Prepared { get; set; }
        public Dictionary<string, FieldReference>? Bindings { get; set; }
        public CalculationDiagnostic? Diagnostic { get; set; }
        public HashSet<GraphKey> Dependencies { get; } = [];
    }
}
