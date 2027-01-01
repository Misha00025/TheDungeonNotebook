using System.Globalization;
using System.Text;
using System.Text.Json;
using MongoDB.Bson;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Views;
using FieldValueType = Tdn.Campaigns.Sheets.ValueType;

namespace Tdn.Campaigns.Persistence.Migrations;

internal static partial class CharactersAndGameSystemConversion
{
    internal sealed record Owner(int CampaignId, Guid OwnerId);
    internal sealed record ReferenceKey(int CampaignId, FieldSourceKind Kind, Guid OldId);
    internal sealed record Document(string Collection, BsonValue Id, BsonDocument Value);
    internal sealed record Omission(Owner Owner, string Kind, int Count);
    internal sealed record ExceptionInfo(int CampaignId, Guid? OwnerId, string Category);
    internal sealed record Output(
        IReadOnlyList<Document> Documents,
        IReadOnlyDictionary<int, string> TemplateDescriptions,
        IReadOnlyDictionary<Owner, string> CharacterDescriptions,
        IReadOnlyDictionary<Owner, string> CreatureDescriptions,
        IReadOnlyDictionary<MarkdownPage, byte[]> Pages,
        IReadOnlyList<Omission> Omissions,
        IReadOnlyDictionary<ReferenceKey, string> Correspondence,
        IReadOnlyList<ExceptionInfo> Exceptions,
        IReadOnlyDictionary<string, int> ExceptionCounts);

    internal const string TemplateSource = "campaignTemplates";
    internal const string CharacterSource = "characterSheets";
    internal const string CreatureSource = "bestiarySheets";
    internal const string FormulaSource = "formulaContents";
    internal const string ViewSource = "viewContents";
    internal const string PresentationSource = "campaignPresentationConfigs";
    internal const string SkillSource = "skillContents";
    internal const string CharacterSkillSource = "characterSkillContents";

    internal static readonly string[] SourceCollections =
    [
        TemplateSource, CharacterSource, CreatureSource, FormulaSource, ViewSource,
        PresentationSource, SkillSource, CharacterSkillSource
    ];

    internal static Output Convert(
        IReadOnlyCollection<int> campaignIds,
        IReadOnlyDictionary<(string Collection, int CampaignId, Guid OwnerId), BsonDocument> source)
    {
        ArgumentNullException.ThrowIfNull(campaignIds);
        ArgumentNullException.ThrowIfNull(source);
        var campaigns = campaignIds.ToHashSet();
        if (campaigns.Count != campaignIds.Count)
            throw Diagnostic(0, null, "duplicate_campaign");

        var input = new Dictionary<(string Collection, int CampaignId, Guid OwnerId), BsonDocument>();
        foreach (var pair in source)
        {
            if (!SourceCollections.Contains(pair.Key.Collection, StringComparer.Ordinal) ||
                !campaigns.Contains(pair.Key.CampaignId))
                throw Diagnostic(pair.Key.CampaignId, pair.Key.OwnerId, "unexpected_source");
            ValidateEnvelope(pair.Key, pair.Value);
            if (!input.TryAdd(pair.Key, pair.Value))
                throw Diagnostic(pair.Key.CampaignId, pair.Key.OwnerId, "duplicate_source");
        }

        var templates = new Dictionary<int, TemplateSnapshot>();
        foreach (var campaignId in campaigns.Order())
        {
            if (input.TryGetValue((TemplateSource, campaignId, Guid.Empty), out var envelope))
                templates.Add(campaignId, ReadTemplate(campaignId, envelope["data"].AsBsonDocument));
            else
                templates.Add(campaignId, TemplateSnapshot.Empty);
        }

        var index = new Dictionary<(int CampaignId, FieldSourceKind Kind, Guid Id), string>();
        var reserved = new Dictionary<int, HashSet<string>>();
        var collisions = new List<ReferenceKey>();
        foreach (var campaignId in campaigns.Order())
        {
            var keys = new HashSet<string>(StringComparer.Ordinal);
            reserved.Add(campaignId, keys);
            var template = templates[campaignId];
            var baseKeys = new HashSet<string>(StringComparer.Ordinal);
            foreach (var field in template.BaseFields)
            {
                if (!baseKeys.Add(field.Key))
                    throw Diagnostic(campaignId, null, "duplicate_base_key");
                keys.Add(field.Key);
                AddDefinition(index, campaignId, FieldSourceKind.Base, field.Id, field.Key);
            }
            var virtualKeys = new HashSet<string>(StringComparer.Ordinal);
            var virtualIds = new HashSet<Guid>();
            foreach (var field in template.VirtualFields)
            {
                if (!virtualKeys.Add(field.Key))
                    throw Diagnostic(campaignId, null, "duplicate_virtual_key");
                if (field.Id == Guid.Empty || !virtualIds.Add(field.Id))
                    throw Diagnostic(campaignId, field.Id, "duplicate_virtual_id");
                if (!keys.Add(field.Key))
                {
                    collisions.Add(new ReferenceKey(campaignId, FieldSourceKind.Virtual, field.Id));
                    continue;
                }
                AddDefinition(index, campaignId, FieldSourceKind.Virtual, field.Id, field.Key);
            }
        }
        foreach (var collision in collisions)
        {
            var original = templates[collision.CampaignId].VirtualFields
                .Single(x => x.Id == collision.OldId).Key;
            var candidate = $"virtual:{original}";
            var indexValue = 2;
            while (!reserved[collision.CampaignId].Add(candidate))
                candidate = $"virtual:{original}:{indexValue++}";
            index.Add((collision.CampaignId, collision.Kind, collision.OldId), candidate);
        }

        var missing = new HashSet<ReferenceKey>();
        foreach (var pair in input)
            CollectReferences(pair.Key, pair.Value["data"].AsBsonDocument, missing);
        var orderedMissing = missing.OrderBy(x => x.CampaignId)
            .ThenBy(x => x.Kind).ThenBy(x => x.OldId.ToString("D"), StringComparer.Ordinal)
            .ToArray();
        foreach (var reference in orderedMissing)
        {
            if (index.ContainsKey((reference.CampaignId, reference.Kind, reference.OldId)))
                continue;
            if (index.Keys.Any(x => x.CampaignId == reference.CampaignId && x.Id == reference.OldId))
                throw Diagnostic(reference.CampaignId, reference.OldId, "contradictory_reference_kind");
            if (index.Keys.Any(x => x.CampaignId != reference.CampaignId && x.Id == reference.OldId))
                throw Diagnostic(reference.CampaignId, reference.OldId, "foreign_reference_owner");
            var number = 1;
            string key;
            do key = $"unavailable:{number++}";
            while (!reserved[reference.CampaignId].Add(key));
            index.Add((reference.CampaignId, reference.Kind, reference.OldId), key);
        }

        var documents = new List<Document>();
        var descriptions = new Dictionary<int, string>();
        var characterDescriptions = new Dictionary<Owner, string>();
        var creatureDescriptions = new Dictionary<Owner, string>();
        var pages = new Dictionary<MarkdownPage, byte[]>();
        var omissions = new List<Omission>();
        var exceptions = new List<ExceptionInfo>();
        foreach (var collision in collisions)
            exceptions.Add(new ExceptionInfo(collision.CampaignId, collision.OldId, "virtual_key_collision"));
        foreach (var reference in orderedMissing)
            if (!templates[reference.CampaignId].BaseFields.Any(x => x.Id == reference.OldId) &&
                !templates[reference.CampaignId].VirtualFields.Any(x => x.Id == reference.OldId))
                exceptions.Add(new ExceptionInfo(reference.CampaignId, reference.OldId, "unavailable_field_reference"));

        foreach (var campaignId in campaigns.Order())
        {
            var templateSource = input.GetValueOrDefault((TemplateSource, campaignId, Guid.Empty));
            if (templateSource is null)
            {
                descriptions.Add(campaignId, string.Empty);
            }
            else
            {
                var fields = templates[campaignId];
                descriptions.Add(campaignId, fields.Description);
                var templateData = BuildTemplate(fields, index, campaignId);
                try
                {
                    documents.Add(new Document(CampaignMongoFormatV3.TemplateCollection, new BsonInt32(campaignId),
                        CampaignMongoFormatV3.Template(campaignId, templateData)));
                }
                catch (SheetStoreException)
                {
                    throw Diagnostic(campaignId, Guid.Empty, "invalid_template_value");
                }
            }

            foreach (var pair in input.Where(x => x.Key.CampaignId == campaignId).OrderBy(x => x.Key.Collection, StringComparer.Ordinal)
                         .ThenBy(x => x.Key.OwnerId))
            {
                var owner = new Owner(campaignId, pair.Key.OwnerId);
                var data = pair.Value["data"].AsBsonDocument;
                switch (pair.Key.Collection)
                {
                    case CharacterSource:
                        if (OptionalArray(data, "BaseRanges", campaignId, owner.OwnerId).Count != 0)
                            throw Diagnostic(campaignId, owner.OwnerId, "character_range");
                        ConvertCharacter(data, owner, index, documents,
                            characterDescriptions, pages, omissions);
                        break;
                    case CreatureSource:
                        ConvertCreature(data, owner, index, documents,
                            creatureDescriptions, pages);
                        break;
                    case FormulaSource:
                        ConvertFormula(data, owner, documents);
                        break;
                    case ViewSource:
                        ConvertView(data, owner, index, documents);
                        break;
                    case PresentationSource:
                        ConvertPresentation(data, owner, input, documents, exceptions);
                        break;
                    case SkillSource:
                    case CharacterSkillSource:
                        ConvertSkill(pair.Key.Collection, pair.Value, owner, index, documents);
                        break;
                }
            }
        }

        return new Output(
            documents,
            descriptions,
            characterDescriptions,
            creatureDescriptions,
            pages,
            omissions,
            index.ToDictionary(x => new ReferenceKey(x.Key.CampaignId, x.Key.Kind, x.Key.Id), x => x.Value),
            exceptions,
            exceptions.GroupBy(x => x.Category, StringComparer.Ordinal)
                .ToDictionary(x => x.Key, x => x.Count(), StringComparer.Ordinal));
    }

    internal static void ValidateEnvelope(
        (string Collection, int CampaignId, Guid OwnerId) key,
        BsonDocument envelope)
    {
        if (envelope is null ||
            !envelope.TryGetValue("_id", out var id) || !id.IsString ||
            !envelope.TryGetValue("campaignId", out var campaign) || !campaign.IsInt32 ||
            !envelope.TryGetValue("resourceId", out var resource) || !resource.IsString ||
            !envelope.TryGetValue("contentRevision", out var revision) || !(revision.IsInt32 || revision.IsInt64) ||
            !envelope.TryGetValue("data", out var data) || !data.IsBsonDocument ||
            envelope.ElementCount != 5 ||
            campaign.AsInt32 != key.CampaignId ||
            !Guid.TryParseExact(resource.AsString, "D", out var owner) || owner != key.OwnerId ||
            id.AsString != $"{key.CampaignId}:{key.OwnerId:N}" ||
            revision.ToInt64() < 1)
            throw Diagnostic(key.CampaignId, key.OwnerId, "invalid_envelope");
        var singleton = key.Collection is TemplateSource or PresentationSource;
        if (singleton != (key.OwnerId == Guid.Empty))
            throw Diagnostic(key.CampaignId, key.OwnerId, "invalid_owner_id");
    }

    private static TemplateSnapshot ReadTemplate(int campaignId, BsonDocument data)
    {
        var baseFields = ReadArray(data, "BaseFields", campaignId, Guid.Empty).Select(item =>
        {
            var d = RequireDocument(item, campaignId, Guid.Empty);
            var id = ReadGuid(d, "Id", campaignId, Guid.Empty);
            var key = ReadString(d, "Key", campaignId, Guid.Empty);
            if (string.IsNullOrWhiteSpace(key))
                throw Diagnostic(campaignId, Guid.Empty, "blank_field_key");
            return new BaseSnapshot(
                id,
                key,
                ReadString(d, "Title", campaignId, Guid.Empty),
                ReadString(d, "Description", campaignId, Guid.Empty),
                ReadEnum<FieldValueType>(d, "ValueType", campaignId, Guid.Empty),
                Required(d, "Value", campaignId, Guid.Empty).DeepClone(),
                ReadArray(d, "Options", campaignId, Guid.Empty).Select(option =>
                {
                    var o = RequireDocument(option, campaignId, Guid.Empty);
                    return new ChoiceOption(
                        ReadString(o, "OptionKey", campaignId, Guid.Empty),
                        ReadString(o, "Title", campaignId, Guid.Empty));
                }).ToArray(),
                ReadInt64(d, "TypeRevision", campaignId, Guid.Empty));
        }).ToArray();
        var virtualFields = ReadArray(data, "VirtualFields", campaignId, Guid.Empty).Select(item =>
        {
            var d = RequireDocument(item, campaignId, Guid.Empty);
            var id = ReadGuid(d, "Id", campaignId, Guid.Empty);
            var key = ReadString(d, "Key", campaignId, Guid.Empty);
            if (string.IsNullOrWhiteSpace(key))
                throw Diagnostic(campaignId, Guid.Empty, "blank_field_key");
            var formulaId = ReadGuid(d, "FormulaId", campaignId, Guid.Empty);
            return new VirtualSnapshot(
                id, key, ReadString(d, "Title", campaignId, Guid.Empty),
                ReadString(d, "Description", campaignId, Guid.Empty),
                ReadEnum<NumericResultType>(d, "ResultType", campaignId, Guid.Empty),
                formulaId, ReadReferenceMap(Required(d, "Bindings", campaignId, Guid.Empty), campaignId, Guid.Empty));
        }).ToArray();
        return new TemplateSnapshot(ReadString(data, "Description", campaignId, Guid.Empty), baseFields, virtualFields);
    }

    private static TemplateData BuildTemplate(TemplateSnapshot snapshot,
        Dictionary<(int CampaignId, FieldSourceKind Kind, Guid Id), string> index, int campaignId)
    {
        var bases = snapshot.BaseFields.Select(field => new BaseDefinition(
            index[(campaignId, FieldSourceKind.Base, field.Id)], field.Title, field.Description,
            field.ValueType, ToJson(field.Value, campaignId, Guid.Empty), field.Options, field.TypeRevision)).ToArray();
        var virtuals = snapshot.VirtualFields.Select(field => new VirtualDefinition(
            index[(campaignId, FieldSourceKind.Virtual, field.Id)], field.Title, field.Description,
            field.ResultType, field.FormulaId, field.Bindings.ToDictionary(x => x.Key,
                x => ToFieldSource(x.Value, campaignId, Guid.Empty, index), StringComparer.Ordinal))).ToArray();
        return new TemplateData(bases, virtuals, []);
    }

    private static void ConvertCharacter(BsonDocument data, Owner owner,
        Dictionary<(int CampaignId, FieldSourceKind Kind, Guid Id), string> index,
        List<Document> documents, Dictionary<Owner, string> descriptions,
        Dictionary<MarkdownPage, byte[]> pages, List<Omission> omissions)
    {
        descriptions.Add(owner, ReadString(data, "Description", owner.CampaignId, owner.OwnerId));
        var body = OptionalString(data, "Body", owner.CampaignId, owner.OwnerId);
        AddPage(body, owner, MarkdownOwner.Character, pages);
        var custom = ReadArray(data, "CustomVirtualFields", owner.CampaignId, owner.OwnerId);
        var overrides = ReadArray(data, "VirtualFormulaOverrides", owner.CampaignId, owner.OwnerId);
        ValidatePersonalFields(custom, owner);
        ValidateOverrides(overrides, owner);
        omissions.Add(new Omission(owner, "CustomVirtualFields", custom.Count));
        omissions.Add(new Omission(owner, "VirtualFormulaOverrides", overrides.Count));
        var values = ReadSavedValues(data, "BaseValues", owner, index);
        try
        {
            documents.Add(new Document(CampaignMongoFormatV3.CharacterCollection,
                new BsonString(CampaignMongoFormatV3.Id(owner.OwnerId)),
                CampaignMongoFormatV3.Character(owner.OwnerId, new CharacterData(values))));
        }
        catch (SheetStoreException)
        {
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_character_value");
        }
    }

    private static void ConvertCreature(BsonDocument data, Owner owner,
        Dictionary<(int CampaignId, FieldSourceKind Kind, Guid Id), string> index,
        List<Document> documents, Dictionary<Owner, string> descriptions,
        Dictionary<MarkdownPage, byte[]> pages)
    {
        foreach (var name in new[] { "CustomVirtualFields", "VirtualFormulaOverrides" })
            if (OptionalArray(data, name, owner.CampaignId, owner.OwnerId).Count != 0)
                throw Diagnostic(owner.CampaignId, owner.OwnerId, "creature_personal_virtual_data");
        descriptions.Add(owner, ReadString(data, "Description", owner.CampaignId, owner.OwnerId));
        AddPage(OptionalString(data, "Body", owner.CampaignId, owner.OwnerId), owner, MarkdownOwner.Creature, pages);
        var values = ReadSavedValues(data, "BaseValues", owner, index);
        var ranges = OptionalArray(data, "BaseRanges", owner.CampaignId, owner.OwnerId)
            .Select(item =>
            {
                var d = RequireDocument(item, owner.CampaignId, owner.OwnerId);
                var fieldId = ReadGuid(d, "BaseFieldId", owner.CampaignId, owner.OwnerId);
                var key = Resolve(index, owner.CampaignId, FieldSourceKind.Base, fieldId, owner.OwnerId);
                return new BaseRange(key, ReadInt64(d, "TypeRevision", owner.CampaignId, owner.OwnerId),
                    ReadEnum<FieldValueType>(d, "ValueType", owner.CampaignId, owner.OwnerId),
                    ToJson(Required(d, "Min", owner.CampaignId, owner.OwnerId), owner.CampaignId, owner.OwnerId),
                    ToJson(Required(d, "Max", owner.CampaignId, owner.OwnerId), owner.CampaignId, owner.OwnerId));
            }).ToArray();
        if (ranges.Any(range => !FieldValues.IsRangeValid(range.ValueType, range.Min, range.Max)))
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_creature_range");
        EnsureUnique(ranges.Select(x => x.Key), owner.CampaignId, owner.OwnerId, "duplicate_creature_range");
        if (values.Select(x => x.Key).Intersect(ranges.Select(x => x.Key), StringComparer.Ordinal).Any())
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "fixed_and_range");
        try
        {
            documents.Add(new Document(CampaignMongoFormatV3.CreatureCollection,
                new BsonString(CampaignMongoFormatV3.Id(owner.OwnerId)),
                CampaignMongoFormatV3.Creature(owner.OwnerId, new CreatureData(values, ranges))));
        }
        catch (SheetStoreException)
        {
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_creature_rule");
        }
    }

    private static void ValidatePersonalFields(BsonArray fields, Owner owner)
    {
        foreach (var item in fields)
        {
            var field = RequireDocument(item, owner.CampaignId, owner.OwnerId);
            _ = ReadGuid(field, "Id", owner.CampaignId, owner.OwnerId);
            _ = ReadString(field, "Key", owner.CampaignId, owner.OwnerId);
            _ = ReadString(field, "Title", owner.CampaignId, owner.OwnerId);
            _ = ReadString(field, "Description", owner.CampaignId, owner.OwnerId);
            _ = ReadEnum<NumericResultType>(field, "ResultType", owner.CampaignId, owner.OwnerId);
            _ = ReadGuid(field, "FormulaId", owner.CampaignId, owner.OwnerId);
            _ = ReadReferenceMap(Required(field, "Bindings", owner.CampaignId, owner.OwnerId),
                owner.CampaignId, owner.OwnerId);
        }
    }

    private static void ValidateOverrides(BsonArray overrides, Owner owner)
    {
        foreach (var item in overrides)
        {
            var value = RequireDocument(item, owner.CampaignId, owner.OwnerId);
            _ = ReadGuid(value, "VirtualFieldId", owner.CampaignId, owner.OwnerId);
            _ = ReadString(value, "Expression", owner.CampaignId, owner.OwnerId);
        }
    }

    private static BaseValue[] ReadSavedValues(BsonDocument data, string name, Owner owner,
        Dictionary<(int CampaignId, FieldSourceKind Kind, Guid Id), string> index)
    {
        var values = ReadArray(data, name, owner.CampaignId, owner.OwnerId).Select(item =>
        {
            var d = RequireDocument(item, owner.CampaignId, owner.OwnerId);
            var id = ReadGuid(d, "BaseFieldId", owner.CampaignId, owner.OwnerId);
            return new BaseValue(Resolve(index, owner.CampaignId, FieldSourceKind.Base, id, owner.OwnerId),
                ReadInt64(d, "TypeRevision", owner.CampaignId, owner.OwnerId),
                ReadEnum<FieldValueType>(d, "ValueType", owner.CampaignId, owner.OwnerId),
                ToJson(Required(d, "Value", owner.CampaignId, owner.OwnerId), owner.CampaignId, owner.OwnerId));
        }).ToArray();
        EnsureUnique(values.Select(x => x.Key), owner.CampaignId, owner.OwnerId, "duplicate_saved_value");
        return values;
    }

    private static void ConvertFormula(BsonDocument data, Owner owner, List<Document> documents)
    {
        var formula = new FormulaContent(
            ReadString(data, "Expression", owner.CampaignId, owner.OwnerId),
            ReadArray(data, "Parameters", owner.CampaignId, owner.OwnerId)
                .Select(x => x.IsString ? x.AsString : throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_formula_parameter"))
                .ToArray());
        documents.Add(new Document(CampaignMongoFormatV3.FormulaCollection, new BsonString(CampaignMongoFormatV3.Id(owner.OwnerId)),
            CampaignMongoFormatV3.Formula(owner.OwnerId, formula)));
    }

    private static void ConvertView(BsonDocument data, Owner owner,
        Dictionary<(int CampaignId, FieldSourceKind Kind, Guid Id), string> index, List<Document> documents)
    {
        var converted = data.DeepClone().AsBsonDocument;
        foreach (var reference in EnumerateLayoutReferences(converted, owner))
            RewriteReference(reference, owner, index);
        var roots = ReadArray(converted, "Roots", owner.CampaignId, owner.OwnerId)
            .Select(x => ConvertNode(x, owner)).ToArray();
        EnsureUnique(EnumerateNodes(roots).Select(x => x.NodeKey), owner.CampaignId, owner.OwnerId, "duplicate_node_key");
        documents.Add(new Document(CampaignMongoFormatV3.ViewCollection, new BsonString(CampaignMongoFormatV3.Id(owner.OwnerId)),
            CampaignMongoFormatV3.View(owner.OwnerId, new ViewData(roots))));
    }

    private static Layout ConvertNode(BsonValue value, Owner owner)
    {
        var d = RequireDocument(value, owner.CampaignId, owner.OwnerId);
        var kindValue = d.GetValue("Kind", d.GetValue("kind", BsonNull.Value));
        if (!kindValue.IsString)
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "unknown_view_node");
        var kind = kindValue.AsString;
        var key = ReadString(d, "NodeKey", owner.CampaignId, owner.OwnerId);
        var title = ReadString(d, "Title", owner.CampaignId, owner.OwnerId);
        var children = ReadArray(d, "Children", owner.CampaignId, owner.OwnerId)
            .Select(x => ConvertNode(x, owner)).ToArray();
        if (kind == "layout")
        {
            var layoutParams = Required(d, "Params", owner.CampaignId, owner.OwnerId);
            return new Layout(key, title, ToJson(layoutParams, owner.CampaignId, owner.OwnerId), children);
        }
        if (kind != "widget")
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "unknown_view_node");
        var rawParams = Required(d, "Params", owner.CampaignId, owner.OwnerId).DeepClone();
        var sources = ReadWidgetSources(d.GetValue("Sources", BsonNull.Value), owner);
        var format = ReadString(d, "Format", owner.CampaignId, owner.OwnerId);
        var parts = ParseWidgetFormat(format, sources);
        var widgetParams = rawParams.IsBsonDocument ? rawParams.AsBsonDocument.DeepClone().AsBsonDocument :
            new BsonDocument("legacyParams", rawParams);
        widgetParams["version"] = 1;
        widgetParams["type"] = "composite";
        widgetParams["parts"] = parts ?? new BsonArray();
        widgetParams["primary"] = BsonNull.Value;
        if (parts is null) widgetParams["legacyFormatError"] = true;
        widgetParams["legacyWidget"] = new BsonDocument
        {
            ["params"] = rawParams,
            ["sources"] = new BsonArray(sources.Select(x => (BsonValue)new BsonDocument
            {
                ["kind"] = x.Kind.ToString(), ["fieldKey"] = x.FieldKey
            })),
            ["format"] = format
        };
        return new Layout(key, title, ToJson(widgetParams, owner.CampaignId, owner.OwnerId), children);
    }

    private static IEnumerable<BsonDocument> EnumerateLayoutReferences(BsonDocument data, Owner owner)
    {
        foreach (var node in ReadArray(data, "Roots", owner.CampaignId, owner.OwnerId))
            foreach (var reference in EnumerateNodeReferences(node, owner))
                yield return reference;
    }

    private static IEnumerable<BsonDocument> EnumerateNodeReferences(BsonValue value, Owner owner)
    {
        var node = RequireDocument(value, owner.CampaignId, owner.OwnerId);
        var kindValue = node.GetValue("Kind", node.GetValue("kind", BsonNull.Value));
        if (!kindValue.IsString)
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "unknown_view_node");
        var nodeKind = kindValue.AsString;
        if (nodeKind == "widget")
        {
            var sources = Required(node, "Sources", owner.CampaignId, owner.OwnerId);
            if (!sources.IsBsonArray)
                throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_widget_sources");
            foreach (var item in sources.AsBsonArray)
            {
                var source = RequireDocument(item, owner.CampaignId, owner.OwnerId);
                yield return source;
            }
        }
        else if (nodeKind == "layout")
        {
            var parameters = Required(node, "Params", owner.CampaignId, owner.OwnerId);
            if (parameters.IsBsonDocument)
            {
                var p = parameters.AsBsonDocument;
                var type = p.GetValue("type", BsonNull.Value);
                if (IsVersionOne(p.GetValue("version", BsonNull.Value)) && type.IsString)
                {
                    switch (type.AsString)
                    {
                        case "composite":
                            if (p.TryGetValue("parts", out var parts))
                            {
                                if (!parts.IsBsonArray)
                                    throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_layout_parts");
                                foreach (var partValue in parts.AsBsonArray)
                                {
                                    if (!partValue.IsBsonDocument) continue;
                                    var part = partValue.AsBsonDocument;
                                    if (part.TryGetValue("source", out var source))
                                    {
                                        if (!source.IsBsonDocument)
                                            throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_layout_reference");
                                        yield return source.AsBsonDocument;
                                    }
                                }
                            }
                            if (p.TryGetValue("primary", out var primary) && primary.IsBsonDocument)
                                yield return primary.AsBsonDocument;
                            else if (p.TryGetValue("primary", out primary) && !primary.IsBsonNull)
                                throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_layout_reference");
                            break;
                        case "resource":
                            foreach (var name in new[] { "current", "maximum" })
                                if (p.TryGetValue(name, out var resourceSource))
                                {
                                    if (resourceSource.IsBsonDocument)
                                        yield return resourceSource.AsBsonDocument;
                                    else if (!resourceSource.IsBsonNull)
                                        throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_layout_reference");
                                }
                            break;
                        case "stat-list":
                            if (p.TryGetValue("entries", out var entries))
                            {
                                if (!entries.IsBsonArray)
                                    throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_layout_entries");
                                foreach (var entryValue in entries.AsBsonArray)
                                {
                                    if (!entryValue.IsBsonDocument)
                                        throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_layout_entry");
                                    if (entryValue.AsBsonDocument.TryGetValue("source", out var entrySource))
                                    {
                                        if (!entrySource.IsBsonDocument)
                                            throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_layout_reference");
                                        yield return entrySource.AsBsonDocument;
                                    }
                                    else
                                        throw Diagnostic(owner.CampaignId, owner.OwnerId, "missing_layout_reference");
                                }
                            }
                            break;
                        case "text-field":
                        case "choice":
                            if (p.TryGetValue("source", out var textSource))
                            {
                                if (textSource.IsBsonDocument)
                                    yield return textSource.AsBsonDocument;
                                else if (!textSource.IsBsonNull)
                                    throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_layout_reference");
                            }
                            break;
                    }
                }
                if (IsVersionOne(p.GetValue("version", BsonNull.Value)) &&
                    p.TryGetValue("legacyWidget", out var legacy) && legacy.IsBsonDocument &&
                    legacy.AsBsonDocument.TryGetValue("sources", out var legacySources))
                {
                    if (!legacySources.IsBsonArray)
                        throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_legacy_widget_sources");
                    foreach (var sourceValue in legacySources.AsBsonArray)
                        yield return RequireDocument(sourceValue, owner.CampaignId, owner.OwnerId);
                }
            }
        }
        else
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "unknown_view_node");

        foreach (var child in ReadArray(node, "Children", owner.CampaignId, owner.OwnerId))
            foreach (var reference in EnumerateNodeReferences(child, owner))
                yield return reference;
    }

    private static void RewriteReference(BsonDocument reference, Owner owner,
        Dictionary<(int CampaignId, FieldSourceKind Kind, Guid Id), string> index)
    {
        var kind = ReadReferenceKind(reference, owner);
        if (kind == FieldSourceKind.Constant)
        {
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_layout_reference");
        }
        var idName = reference.Contains("FieldId") ? "FieldId" : "fieldId";
        var id = ReadReferenceId(reference, owner);
        var key = Resolve(index, owner.CampaignId, kind, id, owner.OwnerId);
        var keyName = reference.Contains("Kind") ? "FieldKey" : "fieldKey";
        if (reference.TryGetValue(keyName, out var existingKey) &&
            (!existingKey.IsString || !string.Equals(existingKey.AsString, key, StringComparison.Ordinal)))
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "conflicting_field_key");
        reference.Remove(idName);
        reference[keyName] = key;
    }

    private static void ConvertPresentation(BsonDocument data, Owner owner,
        IReadOnlyDictionary<(string Collection, int CampaignId, Guid OwnerId), BsonDocument> input,
        List<Document> documents, List<ExceptionInfo> exceptions)
    {
        var defaultsSource = Required(data, "Defaults", owner.CampaignId, owner.OwnerId);
        var contextSource = Required(data, "ContextParams", owner.CampaignId, owner.OwnerId);
        if (!defaultsSource.IsBsonDocument || !contextSource.IsBsonDocument)
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_presentation");
        var defaults = new Dictionary<string, Guid>(StringComparer.Ordinal);
        foreach (var pair in defaultsSource.AsBsonDocument)
        {
            if (!pair.Value.IsString ||
                !(Guid.TryParseExact(pair.Value.AsString, "N", out var id) ||
                  Guid.TryParseExact(pair.Value.AsString, "D", out id)) ||
                id == Guid.Empty)
                throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_default_view");
            if (!input.ContainsKey((ViewSource, owner.CampaignId, id)))
                throw Diagnostic(owner.CampaignId, id, "default_view_missing");
            if (!defaults.TryAdd(pair.Name, id))
                throw Diagnostic(owner.CampaignId, owner.OwnerId, "duplicate_default");
        }
        var parameters = new Dictionary<string, JsonElement>(StringComparer.Ordinal);
        foreach (var pair in contextSource.AsBsonDocument)
            if (!parameters.TryAdd(pair.Name, ToJson(pair.Value, owner.CampaignId, owner.OwnerId)))
                throw Diagnostic(owner.CampaignId, owner.OwnerId, "duplicate_context_key");
        var deleting = OptionalArray(data, "DeletingViewIds", owner.CampaignId, owner.OwnerId)
            .Select(x => ParseGuid(x, owner.CampaignId, owner.OwnerId)).ToArray();
        EnsureUnique(deleting, owner.CampaignId, owner.OwnerId, "duplicate_deleting_view");
        foreach (var id in deleting)
        {
            if (defaults.Values.Contains(id))
                exceptions.Add(new ExceptionInfo(owner.CampaignId, id, "deleting_view_still_assigned"));
            else if (input.ContainsKey((ViewSource, owner.CampaignId, id)))
                exceptions.Add(new ExceptionInfo(owner.CampaignId, id, "deleting_view_still_published"));
            else
                exceptions.Add(new ExceptionInfo(owner.CampaignId, id, "deleting_view_absent_unassigned"));
        }
        documents.Add(new Document(CampaignMongoFormatV3.PresentationSettingsCollection, new BsonInt32(owner.CampaignId),
            CampaignMongoFormatV3.Presentation(owner.CampaignId, new PresentationSettings(defaults, parameters))));
    }

    private static void ConvertSkill(string collection, BsonDocument envelope, Owner owner,
        Dictionary<(int CampaignId, FieldSourceKind Kind, Guid Id), string> index, List<Document> documents)
    {
        var rewritten = envelope.DeepClone().AsBsonDocument;
        var data = rewritten["data"].AsBsonDocument;
        if (collection == SkillSource)
        {
            _ = ReadString(data, "Description", owner.CampaignId, owner.OwnerId);
            ValidateCatalogAttributes(data, owner);
            if (data.TryGetValue("SkillActivation", out var activation))
            {
                if (!activation.IsBsonDocument || !activation.AsBsonDocument.TryGetValue("Modifiers", out var modifiers) ||
                    !modifiers.IsBsonArray)
                    throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_skill_activation");
                if (!activation.AsBsonDocument.TryGetValue("IsSwitchable", out var switchable) || !switchable.IsBoolean)
                    throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_skill_activation");
                foreach (var modifier in modifiers.AsBsonArray)
                    RewriteModifier(RequireDocument(modifier, owner.CampaignId, owner.OwnerId), owner, index, false);
            }
        }
        else
        {
            ValidateCatalogAttributes(data, owner);
            if (data.TryGetValue("isActive", out var active) && !active.IsBoolean)
                throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_skill_active_state");
            if (data.TryGetValue("appliedModifiers", out var modifiersValue))
            {
                if (!modifiersValue.IsBsonArray)
                    throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_applied_modifiers");
                foreach (var modifier in modifiersValue.AsBsonArray)
                {
                    var d = RequireDocument(modifier, owner.CampaignId, owner.OwnerId);
                    var sourceKind = ReadString(d, "SourceKind", owner.CampaignId, owner.OwnerId);
                    var sourceId = ReadGuid(d, "SourceId", owner.CampaignId, owner.OwnerId);
                    if (sourceKind != "Skill" || sourceId != owner.OwnerId)
                        throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_skill_source");
                    _ = ReadGuid(d, "Id", owner.CampaignId, owner.OwnerId);
                    var snapshot = Required(d, "FormulaContent", owner.CampaignId, owner.OwnerId);
                    if (!snapshot.IsBsonDocument)
                        throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_skill_snapshot");
                    _ = ReadString(snapshot.AsBsonDocument, "Expression", owner.CampaignId, owner.OwnerId);
                    _ = ReadArray(snapshot.AsBsonDocument, "Parameters", owner.CampaignId, owner.OwnerId)
                        .Select(value => value.IsString ? value.AsString :
                            throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_skill_snapshot")).ToArray();
                    RewriteModifier(d, owner, index, true);
                }
            }
        }
        var target = collection == SkillSource ? "keyedSkillContents" : "keyedCharacterSkillContents";
        documents.Add(new Document(target, Required(envelope, "_id", owner.CampaignId, owner.OwnerId).DeepClone(), rewritten));
    }

    private static void ValidateCatalogAttributes(BsonDocument data, Owner owner)
    {
        foreach (var item in ReadArray(data, "Attributes", owner.CampaignId, owner.OwnerId))
        {
            var attribute = RequireDocument(item, owner.CampaignId, owner.OwnerId);
            _ = ReadGuid(attribute, "Id", owner.CampaignId, owner.OwnerId);
            _ = ReadGuid(attribute, "AttributeId", owner.CampaignId, owner.OwnerId);
            _ = ToJson(Required(attribute, "Value", owner.CampaignId, owner.OwnerId),
                owner.CampaignId, owner.OwnerId);
            _ = ReadEnum<AttributeEditLevel>(attribute, "EditLevel", owner.CampaignId, owner.OwnerId);
        }
    }

    private static void RewriteModifier(BsonDocument modifier, Owner owner,
        Dictionary<(int CampaignId, FieldSourceKind Kind, Guid Id), string> index, bool applied)
    {
        _ = ReadEnum<SkillModifierOperation>(modifier, "Operation", owner.CampaignId, owner.OwnerId);
        if (!applied)
            _ = ReadGuid(modifier, "FormulaId", owner.CampaignId, owner.OwnerId);
        const string targetName = "Target";
        var target = Required(modifier, targetName, owner.CampaignId, owner.OwnerId);
        if (!target.IsBsonDocument)
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_modifier_target");
        var targetKind = ReadReferenceKind(target.AsBsonDocument, owner);
        if (targetKind == FieldSourceKind.Constant)
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_modifier_target");
        RequireLegacyReferenceShape(target.AsBsonDocument, targetKind, owner.CampaignId, owner.OwnerId);
        RewriteReference(target.AsBsonDocument, owner, index);
        var bindings = Required(modifier, "Bindings", owner.CampaignId, owner.OwnerId);
        if (!bindings.IsBsonDocument)
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_modifier_bindings");
        foreach (var binding in bindings.AsBsonDocument)
        {
            if (!binding.Value.IsBsonDocument)
                throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_modifier_binding");
            var kind = ReadReferenceKind(binding.Value.AsBsonDocument, owner);
            if (kind == FieldSourceKind.Constant)
                _ = ReadConstant(binding.Value.AsBsonDocument, owner.CampaignId, owner.OwnerId);
            else
            {
                RequireLegacyReferenceShape(binding.Value.AsBsonDocument, kind, owner.CampaignId, owner.OwnerId);
                RewriteReference(binding.Value.AsBsonDocument, owner, index);
            }
        }
    }

    private static BsonArray? ParseWidgetFormat(string format, IReadOnlyList<FieldSource> sources)
    {
        var parts = new BsonArray();
        var literal = new StringBuilder();
        for (var cursor = 0; cursor < format.Length;)
        {
            if (format[cursor] != '$')
            {
                literal.Append(format[cursor++]);
                continue;
            }
            if (format.AsSpan(cursor).StartsWith("$$", StringComparison.Ordinal))
            {
                literal.Append('$');
                cursor += 2;
                continue;
            }
            var match = System.Text.RegularExpressions.Regex.Match(format[cursor..], @"^\$(\d+)|^\$\{(\d+):s\}");
            if (!match.Success)
                return null;
            var index = int.TryParse(match.Groups[1].Success ? match.Groups[1].Value : match.Groups[2].Value,
                NumberStyles.None, CultureInfo.InvariantCulture, out var parsed) ? parsed : -1;
            if (index < 1 || index > sources.Count)
                return null;
            if (literal.Length > 0)
            {
                parts.Add(new BsonDocument("text", literal.ToString()));
                literal.Clear();
            }
            var source = sources[index - 1];
            var part = new BsonDocument("source", new BsonDocument
            {
                ["kind"] = source.Kind.ToString(), ["fieldKey"] = source.FieldKey!
            });
            if (match.Groups[2].Success) part["signed"] = true;
            parts.Add(part);
            cursor += match.Length;
        }
        if (literal.Length > 0) parts.Add(new BsonDocument("text", literal.ToString()));
        return parts;
    }

    private static FieldSource[] ReadWidgetSources(BsonValue value, Owner owner)
    {
        if (!value.IsBsonArray)
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_widget_sources");
        return value.AsBsonArray.Select(item =>
        {
            var d = RequireDocument(item, owner.CampaignId, owner.OwnerId);
            var kind = ReadKind(Required(d, "Kind", owner.CampaignId, owner.OwnerId), owner);
            if (kind == FieldSourceKind.Constant)
                throw Diagnostic(owner.CampaignId, owner.OwnerId, "constant_widget_source");
            if (d.ElementCount != 2 || !d.TryGetValue("FieldKey", out var key) ||
                !key.IsString || string.IsNullOrWhiteSpace(key.AsString))
                throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_widget_source");
            return new FieldSource(kind, key.AsString);
        }).ToArray();
    }

    private static void CollectReferences((string Collection, int CampaignId, Guid OwnerId) key,
        BsonDocument data, HashSet<ReferenceKey> references)
    {
        var campaignId = key.CampaignId;
        var ownerId = key.OwnerId;
        void Add(BsonValue raw)
        {
            if (!raw.IsBsonDocument) throw Diagnostic(campaignId, ownerId, "invalid_field_reference");
            var d = raw.AsBsonDocument;
            var kind = ReadReferenceKind(d, new Owner(campaignId, ownerId));
            if (kind == FieldSourceKind.Constant) return;
            references.Add(new ReferenceKey(campaignId, kind,
                ReadReferenceId(d, new Owner(campaignId, ownerId))));
        }
        void Modifier(BsonDocument d)
        {
            Add(Required(d, "Target", campaignId, ownerId));
            var bindings = Required(d, "Bindings", campaignId, ownerId);
            if (!bindings.IsBsonDocument) throw Diagnostic(campaignId, ownerId, "invalid_bindings");
            foreach (var binding in bindings.AsBsonDocument) Add(binding.Value);
        }

        if (key.Collection == TemplateSource)
        {
            foreach (var field in OptionalArray(data, "VirtualFields", campaignId, ownerId))
            {
                var d = RequireDocument(field, campaignId, ownerId);
                var bindings = Required(d, "Bindings", campaignId, ownerId);
                if (!bindings.IsBsonDocument) throw Diagnostic(campaignId, ownerId, "invalid_bindings");
                foreach (var binding in bindings.AsBsonDocument) Add(binding.Value);
            }
        }
        else if (key.Collection is CharacterSource or CreatureSource)
        {
            foreach (var field in ReadArray(data, "BaseValues", campaignId, ownerId))
                references.Add(new ReferenceKey(campaignId, FieldSourceKind.Base,
                    ReadGuid(RequireDocument(field, campaignId, ownerId), "BaseFieldId", campaignId, ownerId)));
            foreach (var field in OptionalArray(data, "BaseRanges", campaignId, ownerId))
                references.Add(new ReferenceKey(campaignId, FieldSourceKind.Base,
                    ReadGuid(RequireDocument(field, campaignId, ownerId), "BaseFieldId", campaignId, ownerId)));
        }
        else if (key.Collection == SkillSource)
        {
            var activation = data.GetValue("SkillActivation", BsonNull.Value);
            if (activation.IsBsonDocument && activation.AsBsonDocument.TryGetValue("Modifiers", out var list) && list.IsBsonArray)
                foreach (var item in list.AsBsonArray) Modifier(RequireDocument(item, campaignId, ownerId));
        }
        else if (key.Collection == CharacterSkillSource)
        {
            var list = data.GetValue("appliedModifiers", BsonNull.Value);
            if (list.IsBsonArray)
                foreach (var item in list.AsBsonArray) Modifier(RequireDocument(item, campaignId, ownerId));
        }
        else if (key.Collection == ViewSource)
        {
            foreach (var reference in EnumerateLayoutReferences(data, new Owner(campaignId, ownerId)))
            {
                var refOwner = new Owner(campaignId, ownerId);
                var kind = ReadReferenceKind(reference, refOwner);
                if (kind == FieldSourceKind.Constant)
                    throw Diagnostic(campaignId, ownerId, "invalid_layout_reference");
                if (reference.Contains("Kind"))
                    RequireLegacyReferenceShape(reference, kind, campaignId, ownerId);
                references.Add(new ReferenceKey(campaignId, kind,
                    ReadReferenceId(reference, refOwner)));
            }
        }
    }

    private static bool IsVersionOne(BsonValue value) =>
        value.IsNumeric && double.IsFinite(value.ToDouble()) && value.ToDouble() == 1d;

    private static void AddPage(string? body, Owner owner, MarkdownOwner kind,
        Dictionary<MarkdownPage, byte[]> pages)
    {
        if (string.IsNullOrEmpty(body)) return;
        var page = new MarkdownPage(owner.CampaignId, owner.OwnerId, kind);
        try
        {
            pages.Add(page, new UTF8Encoding(false, true).GetBytes(body));
        }
        catch (EncoderFallbackException)
        {
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_markdown_encoding");
        }
    }

    private static FieldSource ToFieldSource(BsonDocument source, int campaignId, Guid ownerId,
        Dictionary<(int CampaignId, FieldSourceKind Kind, Guid Id), string> index)
    {
        var kind = ReadReferenceKind(source, new Owner(campaignId, ownerId));
        if (kind == FieldSourceKind.Constant)
            return new FieldSource(kind, Value: ReadConstant(source, campaignId, ownerId));
        RequireLegacyReferenceShape(source, kind, campaignId, ownerId);
        return new FieldSource(kind, Resolve(index, campaignId, kind,
            ReadReferenceId(source, new Owner(campaignId, ownerId)), ownerId));
    }

    private static double ReadConstant(BsonDocument source, int campaignId, Guid ownerId)
    {
        RequireLegacyReferenceShape(source, FieldSourceKind.Constant, campaignId, ownerId);
        var value = source.GetValue(source.Contains("Value") ? "Value" : "value", BsonNull.Value);
        if (!value.IsNumeric || !double.IsFinite(value.ToDouble()))
            throw Diagnostic(campaignId, ownerId, "invalid_constant");
        return value.ToDouble();
    }

    private static Dictionary<string, BsonDocument> ReadReferenceMap(BsonValue value, int campaignId, Guid ownerId)
    {
        if (!value.IsBsonDocument) throw Diagnostic(campaignId, ownerId, "invalid_bindings");
        var result = new Dictionary<string, BsonDocument>(StringComparer.Ordinal);
        foreach (var pair in value.AsBsonDocument)
            if (!pair.Value.IsBsonDocument || !result.TryAdd(pair.Name, pair.Value.AsBsonDocument))
                throw Diagnostic(campaignId, ownerId, "invalid_binding");
        return result;
    }

    private static void AddDefinition(Dictionary<(int CampaignId, FieldSourceKind Kind, Guid Id), string> index,
        int campaignId, FieldSourceKind kind, Guid id, string key)
    {
        if (id == Guid.Empty || !index.TryAdd((campaignId, kind, id), key))
            throw Diagnostic(campaignId, id, "duplicate_field_id");
    }

    private static void RequireLegacyReferenceShape(BsonDocument source, FieldSourceKind kind,
        int campaignId, Guid ownerId)
    {
        var idName = source.Contains("FieldId") ? "FieldId" : "fieldId";
        var valueName = source.Contains("Value") ? "Value" : "value";
        var expected = kind == FieldSourceKind.Constant ? valueName : idName;
        var kindName = source.Contains("Kind") ? "Kind" : "kind";
        if (source.ElementCount != 2 || !source.Contains(kindName) || !source.Contains(expected) ||
            source.Contains(kind == FieldSourceKind.Constant ? idName : valueName))
            throw Diagnostic(campaignId, ownerId, "invalid_field_reference");
    }

    private static FieldSourceKind ReadReferenceKind(BsonDocument source, Owner owner)
    {
        if (source.Contains("Kind") && source.Contains("kind"))
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "ambiguous_reference_kind");
        var name = source.Contains("Kind") ? "Kind" : "kind";
        return ReadKind(source.GetValue(name, BsonNull.Value), owner);
    }

    private static Guid ReadReferenceId(BsonDocument source, Owner owner)
    {
        if (source.Contains("FieldId") && source.Contains("fieldId"))
            throw Diagnostic(owner.CampaignId, owner.OwnerId, "ambiguous_reference_id");
        var name = source.Contains("FieldId") ? "FieldId" : "fieldId";
        return ReadGuid(source, name, owner.CampaignId, owner.OwnerId);
    }

    private static string Resolve(Dictionary<(int CampaignId, FieldSourceKind Kind, Guid Id), string> index,
        int campaignId, FieldSourceKind kind, Guid id, Guid ownerId)
    {
        if (kind is not (FieldSourceKind.Base or FieldSourceKind.Virtual) || id == Guid.Empty ||
            !index.TryGetValue((campaignId, kind, id), out var key))
            throw Diagnostic(campaignId, ownerId, "unresolved_reference");
        return key;
    }

    private static void EnsureUnique<T>(IEnumerable<T> values, int campaignId, string category) =>
        EnsureUnique(values, campaignId, Guid.Empty, category);

    private static void EnsureUnique<T>(IEnumerable<T> values, int campaignId, Guid ownerId, string category)
    {
        var seen = new HashSet<T>();
        foreach (var value in values)
            if (!seen.Add(value)) throw Diagnostic(campaignId, ownerId, category);
    }

    private static IEnumerable<Layout> EnumerateNodes(IEnumerable<Layout> roots)
    {
        foreach (var node in roots)
        {
            yield return node;
            foreach (var child in EnumerateNodes(node.Children)) yield return child;
        }
    }

    private static BsonArray ReadArray(BsonDocument document, string name, int campaignId, Guid ownerId)
    {
        var value = Required(document, name, campaignId, ownerId);
        return value.IsBsonArray ? value.AsBsonArray : throw Diagnostic(campaignId, ownerId, "invalid_array");
    }

    private static BsonArray OptionalArray(BsonDocument document, string name, int campaignId, Guid ownerId)
    {
        if (!document.TryGetValue(name, out var value) || value.IsBsonNull) return new BsonArray();
        return value.IsBsonArray ? value.AsBsonArray : throw Diagnostic(campaignId, ownerId, "invalid_optional_array");
    }

    private static BsonValue Required(BsonDocument document, string name, int campaignId, Guid ownerId) =>
        document.TryGetValue(name, out var value) ? value : throw Diagnostic(campaignId, ownerId, "missing_required_value");

    private static BsonDocument RequireDocument(BsonValue value, int campaignId, Guid ownerId) =>
        value.IsBsonDocument ? value.AsBsonDocument : throw Diagnostic(campaignId, ownerId, "invalid_document");

    private static string ReadString(BsonDocument document, string name, int campaignId, Guid ownerId)
    {
        var value = Required(document, name, campaignId, ownerId);
        return value.IsString ? value.AsString : throw Diagnostic(campaignId, ownerId, "invalid_string");
    }

    private static string? OptionalString(BsonDocument document, string name, int campaignId, Guid ownerId)
    {
        if (!document.TryGetValue(name, out var value) || value.IsBsonNull) return null;
        return value.IsString ? value.AsString : throw Diagnostic(campaignId, ownerId, "invalid_optional_string");
    }

    private static Guid ReadGuid(BsonDocument document, string name, int campaignId, Guid ownerId) =>
        ParseGuid(Required(document, name, campaignId, ownerId), campaignId, ownerId);

    private static Guid ParseGuid(BsonValue value, int campaignId, Guid ownerId) =>
        value.IsString && Guid.TryParseExact(value.AsString, "D", out var id) && id != Guid.Empty
            ? id : throw Diagnostic(campaignId, ownerId, "invalid_guid");

    private static long ReadInt64(BsonDocument document, string name, int campaignId, Guid ownerId)
    {
        var value = Required(document, name, campaignId, ownerId);
        if (value.IsInt32 || value.IsInt64) return value.ToInt64();
        throw Diagnostic(campaignId, ownerId, "invalid_integer");
    }

    private static T ReadEnum<T>(BsonDocument document, string name, int campaignId, Guid ownerId)
        where T : struct, Enum
    {
        var value = Required(document, name, campaignId, ownerId);
        if (value.IsInt32 && Enum.IsDefined(typeof(T), value.AsInt32))
            return (T)Enum.ToObject(typeof(T), value.AsInt32);
        if (value.IsInt64 && value.AsInt64 is >= int.MinValue and <= int.MaxValue &&
            Enum.IsDefined(typeof(T), (int)value.AsInt64))
            return (T)Enum.ToObject(typeof(T), (int)value.AsInt64);
        throw Diagnostic(campaignId, ownerId, "invalid_enum");
    }

    private static FieldSourceKind ReadKind(BsonValue value, Owner owner)
    {
        if (value.IsString && Enum.TryParse<FieldSourceKind>(value.AsString, false, out var text) &&
            Enum.IsDefined(text)) return text;
        if (value.IsInt32 && Enum.IsDefined(typeof(FieldSourceKind), value.AsInt32))
            return (FieldSourceKind)value.AsInt32;
        if (value.IsInt64 && value.AsInt64 is >= int.MinValue and <= int.MaxValue &&
            Enum.IsDefined(typeof(FieldSourceKind), (int)value.AsInt64))
            return (FieldSourceKind)(int)value.AsInt64;
        throw Diagnostic(owner.CampaignId, owner.OwnerId, "invalid_reference_kind");
    }

    private static JsonElement ToJson(BsonValue value, int campaignId, Guid ownerId)
    {
        try
        {
            using var json = JsonDocument.Parse(value.ToJson(new MongoDB.Bson.IO.JsonWriterSettings
            {
                OutputMode = MongoDB.Bson.IO.JsonOutputMode.RelaxedExtendedJson
            }));
            return json.RootElement.Clone();
        }
        catch (Exception exception) when (exception is FormatException or InvalidOperationException or JsonException or MongoDB.Bson.BsonException)
        {
            throw Diagnostic(campaignId, ownerId, "invalid_json_value");
        }
    }

    private static CampaignMigrationDiagnosticException Diagnostic(int campaignId, Guid? ownerId, string category) =>
        new($"003_CharactersAndGameSystem conversion {category}; campaignId={campaignId}; ownerId={(ownerId is null ? "none" : ownerId.Value.ToString("D"))}.");

    private sealed record TemplateSnapshot(string Description, BaseSnapshot[] BaseFields, VirtualSnapshot[] VirtualFields)
    {
        internal static TemplateSnapshot Empty { get; } = new(string.Empty, [], []);
    }

    private sealed record BaseSnapshot(Guid Id, string Key, string Title, string Description,
        FieldValueType ValueType, BsonValue Value, ChoiceOption[] Options, long TypeRevision);
    private sealed record VirtualSnapshot(Guid Id, string Key, string Title, string Description,
        NumericResultType ResultType, Guid FormulaId, Dictionary<string, BsonDocument> Bindings);
}
