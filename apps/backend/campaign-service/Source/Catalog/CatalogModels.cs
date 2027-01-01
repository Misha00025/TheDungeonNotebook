using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.Json.Serialization;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Computation;

namespace Tdn.Campaigns.Catalog;

public interface ICatalogType
{
    static abstract string DefinitionsTable { get; }
    static abstract string CharacterEntriesTable { get; }
    static abstract string AdditionReceiptsTable { get; }
    static abstract string AttributeDefinitionsCollection { get; }
    static abstract string ContentsCollection { get; }
    static abstract string CharacterContentsCollection { get; }
    static abstract string GroupsCollection { get; }
    static abstract bool HasQuantity { get; }
}

public sealed class ItemCatalog : ICatalogType
{
    public static string DefinitionsTable => "ItemDefinitions";
    public static string CharacterEntriesTable => "CharacterItems";
    public static string AdditionReceiptsTable => "ItemAdditionReceipts";
    public static string AttributeDefinitionsCollection => "itemAttributeDefinitions";
    public static string ContentsCollection => "itemContents";
    public static string CharacterContentsCollection => "characterItemContents";
    public static string GroupsCollection => "itemGroups";
    public static bool HasQuantity => true;
}

public sealed class SkillCatalog : ICatalogType
{
    public static string DefinitionsTable => "SkillDefinitions";
    public static string CharacterEntriesTable => "CharacterSkills";
    public static string AdditionReceiptsTable => "SkillAdditionReceipts";
    public static string AttributeDefinitionsCollection => "skillAttributeDefinitions";
    public static string ContentsCollection => "keyedSkillContents";
    public static string CharacterContentsCollection => "keyedCharacterSkillContents";
    public static string GroupsCollection => "skillGroups";
    public static bool HasQuantity => false;
}

public enum QuantityUnit { Whole, Fractional, Single }
public enum AttributeEditLevel { Definition, Character }

public sealed class CatalogEntry<TCatalog> where TCatalog : ICatalogType
{
    public Guid Id { get; set; }
    public int CampaignId { get; set; }
    public Tdn.Campaigns.Campaigns.Campaign Campaign { get; set; } = null!;
    public string Name { get; set; } = string.Empty;
    public int? CreatorUserId { get; set; }
    public bool IsHidden { get; set; }
    public QuantityUnit? QuantityUnit { get; set; }
    public bool AllowNegative { get; set; }
    public long MetadataRevision { get; set; } = 1;
}

public sealed class CharacterCatalogEntry<TCatalog> where TCatalog : ICatalogType
{
    public Guid Id { get; set; }
    public int CampaignId { get; set; }
    public Guid CharacterId { get; set; }
    public Tdn.Campaigns.Sheets.CharacterMetadata? Character { get; set; }
    public Guid CatalogEntryId { get; set; }
    public CatalogEntry<TCatalog>? CatalogEntry { get; set; }
    public decimal? Quantity { get; set; }
    public long MetadataRevision { get; set; } = 1;
}

public sealed class BestiaryCatalogChoice<TCatalog> where TCatalog : ICatalogType
{
    public Guid Id { get; set; }
    public int CampaignId { get; set; }
    public Guid CreatureId { get; set; }
    public BestiaryCreature? Creature { get; set; }
    public Guid CatalogEntryId { get; set; }
    public CatalogEntry<TCatalog>? CatalogEntry { get; set; }
    public decimal? Quantity { get; set; }
    public double? Chance { get; set; }
    public long MetadataRevision { get; set; } = 1;
}

public record CatalogEntryDto(Guid Id, int CampaignId, string Name, int? CreatorUserId, bool IsHidden, QuantityUnit? QuantityUnit, bool AllowNegative, long MetadataRevision);
public sealed record CatalogAttributeDefinition(Guid Id, string Title, string TypeKey, ChoiceOption[] Options);
public sealed record CatalogAttributeSchema(CatalogAttributeDefinition[] Definitions);
public sealed record CatalogAttributeSchemaEnvelope(int CampaignId, long ContentRevision, CatalogAttributeSchema Data);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CatalogAttributeValue(
    [property: JsonRequired] Guid Id,
    [property: JsonRequired] Guid AttributeId,
    [property: JsonRequired] JsonElement Value,
    [property: JsonRequired] AttributeEditLevel EditLevel);
public sealed record CatalogContent(string Description, CatalogAttributeValue[] Attributes)
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public SkillActivation? SkillActivation { get; init; }
}
public sealed record SkillActivationModifier(
    [property: JsonRequired] FieldSource Target,
    [property: JsonRequired] SkillModifierOperation Operation,
    [property: JsonRequired] Guid FormulaId,
    [property: JsonRequired, JsonConverter(typeof(FieldSourceBindingsJsonConverter))] Dictionary<string, FieldSource> Bindings);

public sealed class FieldSourceBindingsJsonConverter : JsonConverter<Dictionary<string, FieldSource>>
{
    public override bool HandleNull => true;

    public override Dictionary<string, FieldSource> Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        using var document = JsonDocument.ParseValue(ref reader);
        if (document.RootElement.ValueKind != JsonValueKind.Object)
            throw new JsonException("Bindings must be an object.");
        var bindings = new Dictionary<string, FieldSource>(StringComparer.Ordinal);
        foreach (var property in document.RootElement.EnumerateObject())
        {
            var source = JsonSerializer.Deserialize<FieldSource>(property.Value.GetRawText(), options)
                ?? throw new JsonException("A binding cannot be null.");
            if (!bindings.TryAdd(property.Name, source))
                throw new JsonException("Duplicate binding name.");
        }
        return bindings;
    }

    public override void Write(Utf8JsonWriter writer, Dictionary<string, FieldSource> bindings, JsonSerializerOptions options)
    {
        if (bindings is null)
            throw new JsonException("Bindings cannot be null.");
        JsonSerializer.Serialize(writer, bindings, typeof(Dictionary<string, FieldSource>), options);
    }
}
public sealed record SkillActivation(
    [property: JsonRequired] bool IsSwitchable,
    [property: JsonRequired] SkillActivationModifier[] Modifiers);
public sealed record CatalogContentEnvelope(int CampaignId, Guid ResourceId, long ContentRevision, CatalogContent Data);
public sealed record CatalogCreateResult(CatalogEntryDto Entry, CatalogContentEnvelope Content);
public sealed record CatalogDefinitionPreparation<TCatalog>(CatalogEntry<TCatalog> Entry, CatalogContent Content, CatalogAttributeSchemaEnvelope Schema) where TCatalog : ICatalogType;
public sealed record CharacterCatalogContent(CatalogAttributeValue[] Attributes)
{
    private bool isActive;
    private AppliedModifier[] appliedModifiers = [];

    [JsonIgnore]
    public bool IsActive { get => isActive; init => isActive = value; }

    [JsonPropertyName("isActive"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool SerializedIsActive { get => isActive; init => isActive = value; }

    [JsonIgnore]
    public AppliedModifier[] AppliedModifiers { get => appliedModifiers; init => appliedModifiers = value ?? []; }

    [JsonPropertyName("appliedModifiers"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public AppliedModifier[]? SerializedAppliedModifiers
    {
        get => appliedModifiers.Length == 0 ? null : appliedModifiers;
        init => appliedModifiers = value ?? [];
    }
}
public sealed record CharacterCatalogEntryDto(Guid Id, int CampaignId, Guid CharacterId, Guid CatalogEntryId, decimal? Quantity, long MetadataRevision);
public sealed record CharacterCatalogEntryEnvelope(CharacterCatalogEntryDto Record, CatalogEntryDto Definition, string DefinitionDescription, CatalogAttributeValue[] EffectiveAttributes, CatalogAttributeValue[] ExplicitAttributes, long DefinitionContentRevision, long LocalContentRevision)
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? IsActive { get; init; }
}
public sealed record CharacterCatalogAddResponse(Guid RequestId, CharacterCatalogEntryEnvelope Entry);

public sealed record BestiaryChoiceRecord(Guid Id, int CampaignId, Guid CharacterId, Guid CatalogEntryId, decimal? Quantity, long MetadataRevision);
public sealed record BestiaryChoiceEnvelope(BestiaryChoiceRecord Record, CatalogEntryDto Definition, string DefinitionDescription, CatalogAttributeValue[] EffectiveAttributes, long DefinitionContentRevision, double? Chance);
public sealed record BestiaryChoiceAddResponse(Guid RequestId, BestiaryChoiceEnvelope Entry);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class BestiaryChoiceAddRequest
{
    [Required] public Guid? RequestId { get; init; }
    [Required] public Guid? CatalogEntryId { get; init; }
    public decimal? Quantity { get; init; }
    public double? Chance { get; init; }
    [Required] public CatalogAttributeValue[]? Attributes { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class BestiaryChoiceQuantityRequest
{
    [Required, Range(1, long.MaxValue)] public long? ExpectedRevision { get; init; }
    [Required] public decimal? Quantity { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class BestiaryChoiceChanceRequest
{
    [Required, Range(1, long.MaxValue)] public long? ExpectedRevision { get; init; }
    [JsonRequired]
    public double? Chance { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record SetSkillActiveRequest
{
    [Required] public string? Command { get; init; }
    [Required] public Guid? SkillEntryId { get; init; }
    [Required] public bool? Active { get; init; }
    [Required, Range(1, long.MaxValue)] public long? ExpectedContentRevision { get; init; }
}

public sealed record SetSkillActiveResponse(Guid SkillEntryId, bool IsActive, long LocalContentRevision);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class CharacterCatalogAddRequest
{
    [Required] public Guid? RequestId { get; init; }
    [Required] public Guid? CatalogEntryId { get; init; }
    public decimal? Quantity { get; init; }
    [Required] public CatalogAttributeValue[]? Attributes { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class CharacterCatalogCreateRequest
{
    [Required] public Guid? RequestId { get; init; }
    [Required] public CharacterCatalogDefinitionInput? Definition { get; init; }
    public decimal? Quantity { get; init; }
    [Required] public CatalogAttributeValue[]? Attributes { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class CharacterCatalogDefinitionInput
{
    [Required] public string? Name { get; init; }
    [Required] public bool? IsHidden { get; init; }
    public QuantityUnit? QuantityUnit { get; init; }
    [Required] public bool? AllowNegative { get; init; }
    [Required(AllowEmptyStrings = true)] public string? Description { get; init; }
    [Required] public CatalogAttributeValue[]? Attributes { get; init; }
    public SkillActivation? SkillActivation { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class CharacterCatalogQuantityUpdateRequest
{
    [Required, Range(1, long.MaxValue)] public long? ExpectedRevision { get; init; }
    [Required] public decimal? Quantity { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class CharacterCatalogAttributesUpdateRequest
{
    [Required, Range(1, long.MaxValue)] public long? ExpectedRevision { get; init; }
    [Required] public CatalogAttributeValue[]? Attributes { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class CatalogCreateRequest
{
    [Required] public Guid? RequestId { get; init; }
    [Required] public string? Name { get; init; }
    [Required] public bool? IsHidden { get; init; }
    public QuantityUnit? QuantityUnit { get; init; }
    [Required] public bool? AllowNegative { get; init; }
    [Required(AllowEmptyStrings = true)] public string? Description { get; init; }
    [Required] public CatalogAttributeValue[]? Attributes { get; init; }
    public SkillActivation? SkillActivation { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class CatalogMetadataUpdateRequest
{
    [Required] public string? Name { get; init; }
    public bool? IsHidden { get; init; }
    public QuantityUnit? QuantityUnit { get; init; }
    public bool? AllowNegative { get; init; }
    [Required, Range(1, long.MaxValue)] public long? ExpectedRevision { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class CatalogContentUpdateRequest
{
    [Required, Range(1, long.MaxValue)] public long? ExpectedRevision { get; init; }
    [Required(AllowEmptyStrings = true)] public string? Description { get; init; }
    [Required] public CatalogAttributeValue[]? Attributes { get; init; }
    public SkillActivation? SkillActivation { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class CatalogAttributesUpdateRequest
{
    [Required, Range(0, long.MaxValue)] public long? ExpectedRevision { get; init; }
    [Required] public CatalogAttributeDefinitionInput[]? Definitions { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class CatalogAttributeDefinitionInput
{
    public Guid? Id { get; init; }
    [Required] public string? Title { get; init; }
    [Required] public string? TypeKey { get; init; }
    [Required] public ChoiceOption[]? Options { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class CatalogAttributeDeleteRequest
{
    [Required, Range(1, long.MaxValue)] public long? ExpectedRevision { get; init; }
}
