namespace Tdn.Campaigns.Computation;

public enum NumericResultType
{
    Integer,
    Number
}

public enum FieldSourceKind
{
    Base,
    Virtual,
    Constant
}

public enum SkillModifierOperation
{
    Add,
    Multiply
}

public sealed record FieldSource(FieldSourceKind Kind, string? FieldKey = null, double? Value = null);

public sealed record VirtualDefinition(
    string Key,
    string Title,
    string Description,
    NumericResultType ResultType,
    Guid FormulaId,
    Dictionary<string, FieldSource> Bindings);

public sealed record FormulaContent(string Expression, string[] Parameters);
