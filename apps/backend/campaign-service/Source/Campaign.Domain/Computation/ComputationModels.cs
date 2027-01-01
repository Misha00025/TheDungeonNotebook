using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Computation;

public sealed record AppliedModifier(
    Guid Id,
    string SourceKind,
    Guid SourceId,
    FieldSource Target,
    SkillModifierOperation Operation,
    FormulaContent FormulaContent,
    Dictionary<string, FieldSource> Bindings);

public sealed record CalculationDiagnostic(string Code, string Message);
public sealed record VirtualResult(string Key, string Title, string Description, NumericResultType ResultType, object? Value, CalculationDiagnostic? Diagnostic);
public sealed record ModifierResult(
    string SourceKind,
    Guid SourceId,
    FieldSource Target,
    SkillModifierOperation Operation,
    double? Value,
    CalculationDiagnostic? Diagnostic);
public sealed record ComputationResult(
    IReadOnlyList<ResolvedBaseField> BaseFields,
    IReadOnlyList<VirtualResult> VirtualFields,
    IReadOnlyList<ModifierResult> ModifierResults);
