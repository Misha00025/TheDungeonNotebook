using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Http;

internal static class SheetHttp
{
    public static object Project(CharacterFull character) => new
    {
        character.Metadata.Id,
        character.Metadata.CampaignId,
        character.Metadata.Name,
        character.Metadata.Description,
        character.Metadata.Importance,
        Permissions = character.Permissions,
        Data = new { baseValues = ProjectValues(character.Data.BaseValues) }
    };

    public static object Project(CreatureFull creature) => new
    {
        creature.Metadata.Id,
        creature.Metadata.CampaignId,
        creature.Metadata.Name,
        creature.Metadata.Description,
        Data = new
        {
            baseValues = ProjectValues(creature.Data.BaseValues),
            baseRanges = creature.Data.BaseRanges.Select(range => new { range.Key, range.Min, range.Max })
        }
    };

    public static (string? Name, string? Description) ReadNameDescription(
        WritableFields fields, bool replace, bool partial = false)
    {
        var name = partial
            ? DefinitionHttp.Optional(fields, "name", DefinitionHttp.ReadString)
            : DefinitionHttp.Required(fields, "name", DefinitionHttp.ReadString);
        var description = replace
            ? DefinitionHttp.Required(fields, "description", DefinitionHttp.ReadString)
            : DefinitionHttp.Optional(fields, "description", DefinitionHttp.ReadString);
        if (replace && description is null)
            throw DefinitionHttp.Invalid("name and description are required.");
        return (name, description);
    }

    public static Importance? ReadImportance(WritableFields fields, string propertyName = "importance")
    {
        if (!fields.Values.TryGetValue(propertyName, out var value))
            return null;
        if (value.Kind == WritableFieldValueKind.Null)
            throw DefinitionHttp.Invalid($"'{propertyName}' must not be null.");
        return DefinitionHttp.ReadEnum<Importance>(value);
    }

    public static async Task<IActionResult> GetContentAsync(
        SheetEditingService editing, SheetOwner owner, int campaignId, Guid id,
        HttpRequest request, CancellationToken ct) =>
        MarkdownHttp.File(await editing.GetDocumentAsync(
            DefinitionHttp.ReadSubject(request), campaignId, owner, id, ct));

    public static async Task<IActionResult> PutContentAsync(
        SheetEditingService editing, SheetOwner owner, int campaignId, Guid id,
        HttpRequest request, CancellationToken ct)
    {
        var content = await MarkdownHttp.ReadAsync(request, ct);
        await editing.PutDocumentAsync(DefinitionHttp.ReadSubject(request), campaignId, owner, id, content, ct);
        return new NoContentResult();
    }

    public static async Task<IActionResult> PatchFieldsAsync(
        SheetEditingService editing, SheetOwner owner, int campaignId, Guid id,
        JsonElement body, HttpRequest request, CancellationToken ct)
    {
        var fields = WritableObjectReader.Parse(body);
        var changes = fields.Values.Select(pair =>
            ReadFieldChange(pair.Key, pair.Value, owner)).ToArray();
        await editing.PatchFieldsAsync(DefinitionHttp.ReadSubject(request), campaignId, owner, id, changes, ct);
        return new NoContentResult();
    }

    public static async Task<IActionResult> GetCharacterSheetAsync(
        SheetReadService sheets, int campaignId, Guid id, HttpRequest request, CancellationToken ct)
    {
        var mode = !request.Query.TryGetValue("mode", out var modes)
            ? "raw"
            : modes.Count == 1 ? modes[0] : null;
        return mode switch
        {
            "raw" => new OkObjectResult(await sheets.GetRawAsync(
                DefinitionHttp.ReadSubject(request), campaignId, id, ct)),
            "computed" => new OkObjectResult(await GetComputedAsync(sheets, campaignId, id, request, ct)),
            _ => throw new CampaignApiInputException("invalid_mode", "mode must be raw or computed.")
        };
    }

    public static Task<ComputedSheet> GetComputedAsync(
        SheetReadService sheets, int campaignId, Guid id, HttpRequest request, CancellationToken ct) =>
        sheets.GetComputedAsync(DefinitionHttp.ReadSubject(request), campaignId, id, ct);

    private static object[] ProjectValues(BaseValue[] values) =>
        values.Select(value => new { value.Key, value.Value }).Cast<object>().ToArray();

    public static object ProjectCreatureSheet(CreatureSheet sheet) => new
    {
        sheet.Description,
        baseFields = sheet.Fields.BaseFields.Select(field => new
        {
            field.Field.Key,
            field.Field.Title,
            field.Field.Description,
            field.Field.ValueType,
            field.Field.Options,
            field.Field.EffectiveValue,
            field.Field.IsExplicit,
            rule = ProjectRule(field.Rule),
            ruleStatus = field.RuleStatus.ToString().ToLowerInvariant()
        }),
        unavailableRules = sheet.Fields.UnavailableRules.Select(rule => new
        {
            rule.Key,
            rule = ProjectRule(rule.Rule)
        })
    };

    private static FieldChange ReadFieldChange(string key, WritableFieldValue value, SheetOwner owner)
    {
        if (owner != SheetOwner.Creature || value.Kind != WritableFieldValueKind.Object)
            return new FieldChange(key, value.JsonValue);

        try
        {
            var fields = DefinitionHttp.ReadObject(value);
            DefinitionHttp.EnsureFields(fields, "range");
            if (!fields.Values.TryGetValue("range", out var rangeValue))
                throw InvalidRange();
            var range = DefinitionHttp.ReadObject(rangeValue);
            DefinitionHttp.EnsureFields(range, "min", "max");
            var min = range.Values.TryGetValue("min", out var minValue) ? minValue.JsonValue : default;
            var max = range.Values.TryGetValue("max", out var maxValue) ? maxValue.JsonValue : default;
            return new FieldChange(key, Min: min, Max: max);
        }
        catch (CampaignApiInputException exception) when (exception.Code == "invalid_request")
        {
            throw InvalidRange();
        }
    }

    private static object? ProjectRule(CreatureRule? rule) =>
        rule is null ? null :
        rule.Value is { } value ? new { value = value.Value } :
        rule.Range is { } range ? new { range = new { range.Min, range.Max } } :
        null;

    private static CampaignApiInputException InvalidRange() =>
        new("invalid_range", "A creature rule must be a fixed value or a range with min and max bounds.");
}
