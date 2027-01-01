using System.Text.Json;
using MongoDB.Bson;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Views;
using SheetValueType = Tdn.Campaigns.Sheets.ValueType;

namespace Tdn.Campaigns.Persistence;

internal static class CampaignMongoFormatV3
{
    internal const string TemplateCollection = "templateData";
    internal const string CharacterCollection = "characterData";
    internal const string CreatureCollection = "creatureData";
    internal const string FormulaCollection = "formulaData";
    internal const string ViewCollection = "viewData";
    internal const string CharacterSettingsCollection = "characterSettings";
    internal const string PresentationSettingsCollection = "presentationSettings";

    internal static string Id(Guid id) => id.ToString("D");

    internal static BsonDocument Template(int campaignId, TemplateData data) => new()
    {
        ["_id"] = campaignId,
        ["baseFields"] = new BsonArray(data.BaseFields.Select(BaseDefinition)),
        ["virtualFields"] = new BsonArray(data.VirtualFields.Select(VirtualDefinition)),
        ["retiredBaseTypes"] = new BsonArray(data.RetiredBaseTypes.Select(RetiredType))
    };

    internal static TemplateData ReadTemplate(int campaignId, BsonDocument document)
    {
        Require(document, ("_id", BsonType.Int32), ("baseFields", BsonType.Array),
            ("virtualFields", BsonType.Array), ("retiredBaseTypes", BsonType.Array));
        if (document["_id"].AsInt32 != campaignId)
            throw Invalid();
        return new TemplateData(
            document["baseFields"].AsBsonArray.Select(ReadBaseDefinition).ToArray(),
            document["virtualFields"].AsBsonArray.Select(ReadVirtualDefinition).ToArray(),
            document["retiredBaseTypes"].AsBsonArray.Select(ReadRetiredType).ToArray());
    }

    internal static BsonDocument Character(Guid id, CharacterData data) => new()
    {
        ["_id"] = Id(id),
        ["baseValues"] = new BsonArray(data.BaseValues.Select(BaseValue))
    };

    internal static CharacterData ReadCharacter(Guid id, BsonDocument document)
    {
        Require(document, ("_id", BsonType.String), ("baseValues", BsonType.Array));
        if (document["_id"].AsString != Id(id))
            throw Invalid();
        return new CharacterData(document["baseValues"].AsBsonArray.Select(ReadBaseValue).ToArray());
    }

    internal static BsonDocument Creature(Guid id, CreatureData data) => new()
    {
        ["_id"] = Id(id),
        ["baseValues"] = new BsonArray(data.BaseValues.Select(BaseValue)),
        ["baseRanges"] = new BsonArray(data.BaseRanges.Select(BaseRange))
    };

    internal static CreatureData ReadCreature(Guid id, BsonDocument document)
    {
        Require(document, ("_id", BsonType.String), ("baseValues", BsonType.Array), ("baseRanges", BsonType.Array));
        if (document["_id"].AsString != Id(id))
            throw Invalid();
        return new CreatureData(
            document["baseValues"].AsBsonArray.Select(ReadBaseValue).ToArray(),
            document["baseRanges"].AsBsonArray.Select(ReadBaseRange).ToArray());
    }

    internal static BsonDocument Formula(Guid id, FormulaContent data) => new()
    {
        ["_id"] = Id(id),
        ["expression"] = data.Expression,
        ["parameters"] = new BsonArray(data.Parameters.Select(x => (BsonValue)x))
    };

    internal static FormulaContent ReadFormula(Guid id, BsonDocument document)
    {
        Require(document, ("_id", BsonType.String), ("expression", BsonType.String), ("parameters", BsonType.Array));
        if (document["_id"].AsString != Id(id) || document["parameters"].AsBsonArray.Any(x => !x.IsString))
            throw Invalid();
        return new FormulaContent(document["expression"].AsString,
            document["parameters"].AsBsonArray.Select(x => x.AsString).ToArray());
    }

    internal static BsonDocument View(Guid id, ViewData data) => new()
    {
        ["_id"] = Id(id),
        ["roots"] = new BsonArray(data.Roots.Select(Layout))
    };

    internal static ViewData ReadView(Guid id, BsonDocument document)
    {
        Require(document, ("_id", BsonType.String), ("roots", BsonType.Array));
        if (document["_id"].AsString != Id(id))
            throw Invalid();
        return new ViewData(document["roots"].AsBsonArray.Select(ReadLayout).ToArray());
    }

    internal static BsonDocument CharacterSettings(int campaignId, CharacterSettings settings) => new()
    {
        ["_id"] = campaignId,
        ["defaultImportance"] = settings.DefaultImportance.ToString()
    };

    internal static CharacterSettings ReadCharacterSettings(int campaignId, BsonDocument document)
    {
        Require(document, ("_id", BsonType.Int32), ("defaultImportance", BsonType.String));
        if (document["_id"].AsInt32 != campaignId ||
            !Enum.TryParse<Importance>(document["defaultImportance"].AsString, false, out var value) ||
            !Enum.IsDefined(value))
            throw Invalid();
        return new CharacterSettings(value);
    }

    internal static BsonDocument Presentation(int campaignId, PresentationSettings settings) => new()
    {
        ["_id"] = campaignId,
        ["defaults"] = StringGuidMap(settings.Defaults),
        ["contextParams"] = JsonMap(settings.ContextParams)
    };

    internal static PresentationSettings ReadPresentation(int campaignId, BsonDocument document)
    {
        Require(document, ("_id", BsonType.Int32), ("defaults", BsonType.Document), ("contextParams", BsonType.Document));
        if (document["_id"].AsInt32 != campaignId)
            throw Invalid();
        var defaults = new Dictionary<string, Guid>(StringComparer.Ordinal);
        foreach (var item in document["defaults"].AsBsonDocument)
            if (!item.Value.IsString || !Guid.TryParseExact(item.Value.AsString, "D", out var id) ||
                !defaults.TryAdd(item.Name, id))
                throw Invalid();
        var parameters = new Dictionary<string, JsonElement>(StringComparer.Ordinal);
        foreach (var item in document["contextParams"].AsBsonDocument)
            if (!item.Value.IsString || !parameters.TryAdd(item.Name, JsonElement.Parse(item.Value.AsString)))
                throw Invalid();
        return new PresentationSettings(defaults, parameters);
    }

    internal static BsonDocument BaseValue(BaseValue value) => new()
    {
        ["key"] = value.Key, ["typeRevision"] = value.TypeRevision,
        ["valueType"] = value.ValueType.ToString(), ["value"] = JsonValue(value.Value, value.ValueType)
    };

    internal static BsonDocument BaseRange(BaseRange value) => new()
    {
        ["key"] = value.Key, ["typeRevision"] = value.TypeRevision,
        ["valueType"] = value.ValueType.ToString(),
        ["min"] = JsonValue(value.Min, value.ValueType), ["max"] = JsonValue(value.Max, value.ValueType)
    };

    internal static BsonValue JsonValue(JsonElement value, SheetValueType type) => type switch
    {
        SheetValueType.Integer when FieldValues.TryInteger(value, out var integer) => new BsonInt64(integer),
        SheetValueType.Number when FieldValues.TryNumber(value, out var number) => new BsonDouble(number),
        SheetValueType.String when value.ValueKind == JsonValueKind.String => new BsonString(value.GetString()!),
        SheetValueType.Boolean when value.ValueKind is JsonValueKind.True or JsonValueKind.False => new BsonBoolean(value.GetBoolean()),
        SheetValueType.SingleChoice when value.ValueKind == JsonValueKind.String => new BsonString(value.GetString()!),
        SheetValueType.MultiChoice when value.ValueKind == JsonValueKind.Array =>
            new BsonArray(value.EnumerateArray().Select(item => item.ValueKind == JsonValueKind.String
                ? (BsonValue)new BsonString(item.GetString()!) : throw Invalid())),
        _ => throw Invalid()
    };

    internal static JsonElement ReadJsonValue(BsonValue value, SheetValueType type)
    {
        return type switch
        {
            SheetValueType.Integer when value.IsInt64 => JsonSerializer.SerializeToElement(value.AsInt64),
            SheetValueType.Number when value.IsDouble && double.IsFinite(value.AsDouble) => JsonSerializer.SerializeToElement(value.AsDouble),
            SheetValueType.String or SheetValueType.SingleChoice when value.IsString => JsonSerializer.SerializeToElement(value.AsString),
            SheetValueType.Boolean when value.IsBoolean => JsonSerializer.SerializeToElement(value.AsBoolean),
            SheetValueType.MultiChoice when value.IsBsonArray && value.AsBsonArray.All(x => x.IsString) =>
                JsonSerializer.SerializeToElement(value.AsBsonArray.Select(x => x.AsString).ToArray()),
            _ => throw Invalid()
        };
    }

    private static BsonDocument BaseDefinition(BaseDefinition field) => new()
    {
        ["key"] = field.Key, ["title"] = field.Title, ["description"] = field.Description,
        ["valueType"] = field.ValueType.ToString(), ["value"] = JsonValue(field.Value, field.ValueType),
        ["options"] = new BsonArray(field.Options.Select(option => new BsonDocument
        {
            ["optionKey"] = option.OptionKey, ["title"] = option.Title
        })),
        ["typeRevision"] = field.TypeRevision
    };

    private static BaseDefinition ReadBaseDefinition(BsonValue value)
    {
        var d = Document(value, ("key", BsonType.String), ("title", BsonType.String),
            ("description", BsonType.String), ("valueType", BsonType.String), ("value", null),
            ("options", BsonType.Array), ("typeRevision", BsonType.Int64));
        var type = ReadEnum<SheetValueType>(d["valueType"]);
        return new BaseDefinition(d["key"].AsString, d["title"].AsString, d["description"].AsString,
            type, ReadJsonValue(d["value"], type), d["options"].AsBsonArray.Select(option =>
            {
                var o = Document(option, ("optionKey", BsonType.String), ("title", BsonType.String));
                return new ChoiceOption(o["optionKey"].AsString, o["title"].AsString);
            }).ToArray(), d["typeRevision"].AsInt64);
    }

    private static BsonDocument VirtualDefinition(VirtualDefinition field) => new()
    {
        ["key"] = field.Key, ["title"] = field.Title, ["description"] = field.Description,
        ["resultType"] = field.ResultType.ToString(), ["formulaId"] = field.FormulaId.ToString("D"),
        ["bindings"] = Bindings(field.Bindings)
    };

    private static VirtualDefinition ReadVirtualDefinition(BsonValue value)
    {
        var d = Document(value, ("key", BsonType.String), ("title", BsonType.String),
            ("description", BsonType.String), ("resultType", BsonType.String),
            ("formulaId", BsonType.String), ("bindings", BsonType.Document));
        if (!Guid.TryParseExact(d["formulaId"].AsString, "D", out var formulaId))
            throw Invalid();
        return new VirtualDefinition(d["key"].AsString, d["title"].AsString, d["description"].AsString,
            ReadEnum<NumericResultType>(d["resultType"]), formulaId, ReadBindings(d["bindings"].AsBsonDocument));
    }

    private static BsonDocument RetiredType(RetiredBaseType value) => new()
    {
        ["key"] = value.Key, ["valueType"] = value.ValueType.ToString(), ["typeRevision"] = value.TypeRevision
    };

    private static RetiredBaseType ReadRetiredType(BsonValue value)
    {
        var d = Document(value, ("key", BsonType.String), ("valueType", BsonType.String), ("typeRevision", BsonType.Int64));
        return new RetiredBaseType(d["key"].AsString, ReadEnum<SheetValueType>(d["valueType"]), d["typeRevision"].AsInt64);
    }

    private static BaseValue ReadBaseValue(BsonValue value)
    {
        var d = Document(value, ("key", BsonType.String), ("typeRevision", BsonType.Int64),
            ("valueType", BsonType.String), ("value", null));
        var type = ReadEnum<SheetValueType>(d["valueType"]);
        return new BaseValue(d["key"].AsString, d["typeRevision"].AsInt64,
            type, ReadJsonValue(d["value"], type));
    }

    private static BaseRange ReadBaseRange(BsonValue value)
    {
        var d = Document(value, ("key", BsonType.String), ("typeRevision", BsonType.Int64),
            ("valueType", BsonType.String), ("min", null), ("max", null));
        var type = ReadEnum<SheetValueType>(d["valueType"]);
        return new BaseRange(d["key"].AsString, d["typeRevision"].AsInt64,
            type, ReadJsonValue(d["min"], type), ReadJsonValue(d["max"], type));
    }

    private static BsonDocument Bindings(IReadOnlyDictionary<string, FieldSource> bindings)
    {
        var result = new BsonDocument();
        foreach (var pair in bindings)
            result.Add(pair.Key, FieldSource(pair.Value));
        return result;
    }

    private static BsonDocument FieldSource(FieldSource source)
    {
        var result = new BsonDocument { ["kind"] = source.Kind.ToString() };
        if (source.Kind is FieldSourceKind.Base or FieldSourceKind.Virtual)
            result["fieldKey"] = source.FieldKey!;
        else if (source.Kind == FieldSourceKind.Constant)
            result["value"] = source.Value!.Value;
        else
            throw Invalid();
        return result;
    }

    private static Dictionary<string, FieldSource> ReadBindings(BsonDocument document)
    {
        var result = new Dictionary<string, FieldSource>(StringComparer.Ordinal);
        foreach (var pair in document)
        {
            if (!pair.Value.IsBsonDocument ||
                !pair.Value.AsBsonDocument.TryGetValue("kind", out var kindValue) ||
                !kindValue.IsString)
                throw Invalid();
            var source = pair.Value.AsBsonDocument;
            var kind = ReadEnum<FieldSourceKind>(kindValue);
            if (kind == FieldSourceKind.Constant)
            {
                if (source.ElementCount != 2 || !source.TryGetValue("value", out var stored) ||
                    !stored.IsNumeric || !double.IsFinite(stored.ToDouble()))
                    throw Invalid();
                result.Add(pair.Name, new FieldSource(kind, Value: stored.ToDouble()));
            }
            else if (kind is FieldSourceKind.Base or FieldSourceKind.Virtual)
            {
                if (source.ElementCount != 2 || !source.TryGetValue("fieldKey", out var key) ||
                    !key.IsString || string.IsNullOrWhiteSpace(key.AsString))
                    throw Invalid();
                result.Add(pair.Name, new FieldSource(kind, key.AsString));
            }
            else
                throw Invalid();
        }
        return result;
    }

    private static BsonDocument Layout(Layout value) => new()
    {
        ["kind"] = "layout", ["nodeKey"] = value.NodeKey, ["title"] = value.Title,
        ["params"] = value.Params.GetRawText(),
        ["children"] = new BsonArray(value.Children.Select(Layout))
    };

    private static Layout ReadLayout(BsonValue value)
    {
        var d = Document(value, ("kind", BsonType.String), ("nodeKey", BsonType.String),
            ("title", BsonType.String), ("params", BsonType.String), ("children", BsonType.Array));
        if (d["kind"].AsString != "layout")
            throw Invalid();
        return new Layout(d["nodeKey"].AsString, d["title"].AsString,
            JsonElement.Parse(d["params"].AsString),
            d["children"].AsBsonArray.Select(ReadLayout).ToArray());
    }

    private static BsonDocument StringGuidMap(IReadOnlyDictionary<string, Guid> values)
    {
        var result = new BsonDocument();
        foreach (var pair in values) result.Add(pair.Key, pair.Value.ToString("D"));
        return result;
    }

    private static BsonDocument JsonMap(IReadOnlyDictionary<string, JsonElement> values)
    {
        var result = new BsonDocument();
        foreach (var pair in values) result.Add(pair.Key, pair.Value.GetRawText());
        return result;
    }

    private static T ReadEnum<T>(BsonValue value) where T : struct, Enum =>
        value.IsString && Enum.TryParse<T>(value.AsString, false, out var parsed) && Enum.IsDefined(parsed)
            ? parsed : throw Invalid();

    private static BsonDocument Document(BsonValue value, params (string Name, BsonType? Type)[] fields)
    {
        if (!value.IsBsonDocument) throw Invalid();
        var document = value.AsBsonDocument;
        Require(document, fields);
        return document;
    }

    private static void Require(BsonDocument document, params (string Name, BsonType? Type)[] fields)
    {
        if (document.ElementCount != fields.Length) throw Invalid();
        foreach (var (name, type) in fields)
            if (!document.TryGetValue(name, out var value) || type is not null && value.BsonType != type)
                throw Invalid();
    }

    private static SheetStoreException Invalid() => new(unavailable: false);
}
