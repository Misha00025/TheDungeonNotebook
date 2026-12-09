using System.ComponentModel.DataAnnotations;
using Tdn.Campaigns.Sheets;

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

[System.Text.Json.Serialization.JsonConverter(typeof(FieldReferenceJsonConverter))]
public sealed record FieldReference(
    [property: System.Text.Json.Serialization.JsonRequired] FieldSourceKind Kind,
    Guid FieldId = default,
    double? Value = null)
{
    [System.Text.Json.Serialization.JsonIgnore]
    public Guid FieldId { get; init; } = FieldId;
    [System.Text.Json.Serialization.JsonIgnore]
    public double? Value { get; init; } = Value;
    [System.Text.Json.Serialization.JsonIgnore]
    public bool FieldIdSpecified { get; init; } = FieldId != Guid.Empty;
    [System.Text.Json.Serialization.JsonIgnore]
    public bool ValueSpecified { get; init; } = Value is not null;
}

public sealed class FieldReferenceJsonConverter : System.Text.Json.Serialization.JsonConverter<FieldReference>
{
    public override FieldReference Read(ref System.Text.Json.Utf8JsonReader reader, Type typeToConvert, System.Text.Json.JsonSerializerOptions options)
    {
        using var document = System.Text.Json.JsonDocument.ParseValue(ref reader);
        if (document.RootElement.ValueKind != System.Text.Json.JsonValueKind.Object)
            throw new System.Text.Json.JsonException("Field references must be objects.");

        FieldSourceKind? kind = null;
        var fieldId = Guid.Empty;
        double? value = null;
        var fieldIdSpecified = false;
        var valueSpecified = false;
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var property in document.RootElement.EnumerateObject())
        {
            if (!seen.Add(property.Name))
                throw new System.Text.Json.JsonException("Duplicate field reference property.");
            switch (property.Name.ToLowerInvariant())
            {
                case "kind":
                    FieldSourceKind parsed;
                    if (property.Value.ValueKind == System.Text.Json.JsonValueKind.String &&
                        Enum.TryParse<FieldSourceKind>(property.Value.GetString(), false, out parsed) &&
                        Enum.IsDefined(parsed))
                    {
                        kind = parsed;
                    }
                    else if (property.Value.ValueKind == System.Text.Json.JsonValueKind.Number &&
                             property.Value.TryGetInt32(out var numeric) && Enum.IsDefined(typeof(FieldSourceKind), numeric))
                    {
                        kind = (FieldSourceKind)numeric;
                    }
                    else
                        throw new System.Text.Json.JsonException("Invalid field reference kind.");
                    break;
                case "fieldid":
                    fieldIdSpecified = true;
                    if (property.Value.ValueKind != System.Text.Json.JsonValueKind.String ||
                        !Guid.TryParse(property.Value.GetString(), out fieldId))
                        throw new System.Text.Json.JsonException("Invalid field reference ID.");
                    break;
                case "value":
                    valueSpecified = true;
                    if (property.Value.ValueKind == System.Text.Json.JsonValueKind.Number &&
                        property.Value.TryGetDouble(out var parsedValue))
                        value = parsedValue;
                    else if (property.Value.ValueKind != System.Text.Json.JsonValueKind.Null)
                        throw new System.Text.Json.JsonException("Invalid field reference value.");
                    break;
                default:
                    var key = property.Name;
                    var truncated = key.Length > 128;
                    var safeKey = System.Text.Json.JsonSerializer.Serialize(key[..Math.Min(key.Length, 128)]);
                    throw new System.Text.Json.JsonException(
                        $"Unknown field reference property: {safeKey}{(truncated ? " (truncated)" : "")}.");
            }
        }
        if (kind is null) throw new System.Text.Json.JsonException("Field reference kind is required.");
        return new FieldReference(kind.Value, fieldId, value)
        {
            FieldIdSpecified = fieldIdSpecified,
            ValueSpecified = valueSpecified
        };
    }

    public override void Write(System.Text.Json.Utf8JsonWriter writer, FieldReference value, System.Text.Json.JsonSerializerOptions options)
    {
        writer.WriteStartObject();
        writer.WriteString("kind", value.Kind.ToString());
        if (value.Kind is FieldSourceKind.Base or FieldSourceKind.Virtual)
            writer.WriteString("fieldId", value.FieldId);
        else if (value.Kind == FieldSourceKind.Constant && value.Value is { } number)
            writer.WriteNumber("value", number);
        else
            throw new System.Text.Json.JsonException("Invalid field reference.");
        writer.WriteEndObject();
    }
}

public sealed record VirtualField(
    Guid Id,
    string Key,
    string Title,
    string Description,
    NumericResultType ResultType,
    Guid FormulaId,
    Dictionary<string, FieldReference> Bindings);

public sealed record FormulaContent(string Expression, string[] Parameters);
public sealed record AppliedModifier(
    Guid Id,
    string SourceKind,
    Guid SourceId,
    FieldReference Target,
    SkillModifierOperation Operation,
    FormulaContent FormulaContent,
    Dictionary<string, FieldReference> Bindings);
public interface IAppliedModifierProvider
{
    Task<IReadOnlyList<AppliedModifier>> GetAppliedModifiersAsync(int campaignId, Guid characterId, CancellationToken cancellationToken);
}
public sealed record VirtualFormulaOverride(Guid VirtualFieldId, string Expression);
public sealed record FormulaInput(Guid Id, long ContentRevision, FormulaContent Data);
public sealed record CalculationDiagnostic(string Code, string Message);
public sealed record VirtualResult(Guid Id, string Key, string Title, string Description, NumericResultType ResultType, object? Value, CalculationDiagnostic? Diagnostic);
public sealed record FormulaRevision(Guid Id, long ContentRevision);
public sealed record ModifierResult(
    string SourceKind,
    Guid SourceId,
    FieldReference Target,
    SkillModifierOperation Operation,
    double? Value,
    CalculationDiagnostic? Diagnostic);
public sealed record ComputationResult(IReadOnlyList<VirtualResult> VirtualFields, IReadOnlyList<FormulaRevision> FormulaContentRevisions)
{
    public IReadOnlyList<EffectiveBaseField> BaseFields { get; init; } = [];
    public IReadOnlyList<ModifierResult> ModifierResults { get; init; } = [];
}
public sealed record FormulaMetadataDto(Guid Id, string Key, int CampaignId, string Name, long MetadataRevision);
public sealed record FormulaCreateRequest
{
    [Required] public Guid? RequestId { get; init; }
    [Required] public string? Name { get; init; }
    [Required] public string? Expression { get; init; }
    [Required] public string[]? Parameters { get; init; }
}
public sealed record FormulaMetadataUpdateRequest
{
    [Required] public string? Name { get; init; }
    [Required, Range(1, long.MaxValue)] public long? ExpectedRevision { get; init; }
}
public sealed record FormulaContentUpdateRequest
{
    [Required] public string? Expression { get; init; }
    [Required] public string[]? Parameters { get; init; }
    [Required, Range(1, long.MaxValue)] public long? ExpectedRevision { get; init; }
}
public sealed record FormulaContentEnvelope(int CampaignId, Guid ResourceId, long ContentRevision, FormulaContent Data);
public sealed record FormulaCreateDto(Guid Id, string Key, int CampaignId, string Name, long MetadataRevision, long ContentRevision);
[System.Text.Json.Serialization.JsonUnmappedMemberHandling(System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow)]
public sealed record VirtualFieldInput
{
    public Guid? Id { get; init; }
    [Required] public string? Key { get; init; }
    [Required(AllowEmptyStrings = true)] public string? Title { get; init; }
    [Required(AllowEmptyStrings = true)] public string? Description { get; init; }
    [Required] public NumericResultType? ResultType { get; init; }
    [Required] public Guid? FormulaId { get; init; }
    [Required] public Dictionary<string, FieldReference>? Bindings { get; init; }
}
public sealed record VirtualFieldsUpdateRequest
{
    [Required, Range(1, long.MaxValue)] public long? ExpectedRevision { get; init; }
    [Required] public VirtualFieldInput[]? VirtualFields { get; init; }
}
public sealed record TemplateVirtualFieldsUpdateRequest
{
    [Required, Range(0, long.MaxValue)] public long? ExpectedRevision { get; init; }
    [Required] public VirtualFieldInput[]? VirtualFields { get; init; }
}
public sealed record VirtualFieldsEnvelope(long ContentRevision, IReadOnlyList<VirtualField> VirtualFields);
public sealed record OverrideInput
{
    [Required] public string? Expression { get; init; }
    [Required, Range(1, long.MaxValue)] public long? ExpectedRevision { get; init; }
}
public sealed record OverridesEnvelope(long ContentRevision, IReadOnlyList<VirtualFormulaOverride> Overrides);
public sealed record ComputedSheetResponse(
    long ContentRevision,
    long TemplateContentRevision,
    IReadOnlyList<FormulaRevision> FormulaContentRevisions,
    string Description,
    IReadOnlyList<EffectiveBaseField> BaseFields,
    IReadOnlyList<VirtualResult> VirtualFields)
{
    public IReadOnlyList<ModifierResult> ModifierResults { get; init; } = [];
}
public sealed record CalculationInputs(
    CharacterMetadata Character,
    ContentEnvelope<TemplateContent> Template,
    ContentEnvelope<CharacterSheet> Sheet,
    IReadOnlyList<EffectiveBaseField> BaseFields);
