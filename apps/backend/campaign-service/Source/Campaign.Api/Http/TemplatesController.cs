using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Sheets;
using ValueType = Tdn.Campaigns.Sheets.ValueType;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/system/template")]
public sealed class TemplatesController(TemplateApplicationService templates) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(int campaignId, CancellationToken cancellationToken)
    {
        var result = await templates.GetAsync(DefinitionHttp.ReadSubject(Request), campaignId, cancellationToken);
        return Ok(new TemplateResponse(result.Metadata.CampaignId, result.Metadata.Name, result.Metadata.Description,
            Project(result.Data)));
    }

    [HttpPut]
    [Consumes("application/json")]
    public Task<IActionResult> PutMetadata(int campaignId, [FromBody] JsonElement body, CancellationToken cancellationToken) =>
        ChangeMetadata(campaignId, body, true, cancellationToken);

    [HttpPatch]
    [Consumes("application/merge-patch+json")]
    public Task<IActionResult> PatchMetadata(int campaignId, [FromBody] JsonElement body, CancellationToken cancellationToken) =>
        ChangeMetadata(campaignId, body, false, cancellationToken);

    [HttpPut("data")]
    [Consumes("application/json")]
    public Task<IActionResult> PutData(int campaignId, [FromBody] JsonElement body, CancellationToken cancellationToken) =>
        ChangeData(campaignId, body, true, cancellationToken);

    [HttpPatch("data")]
    [Consumes("application/merge-patch+json")]
    public Task<IActionResult> PatchData(int campaignId, [FromBody] JsonElement body, CancellationToken cancellationToken) =>
        ChangeData(campaignId, body, false, cancellationToken);

    private async Task<IActionResult> ChangeMetadata(int campaignId, JsonElement body, bool replace, CancellationToken ct)
    {
        var fields = WritableObjectReader.Parse(body);
        DefinitionHttp.EnsureFields(fields, "name", "description");
        var change = new TemplateMetadataChange(
            DefinitionHttp.Optional(fields, "name", DefinitionHttp.ReadString),
            DefinitionHttp.Optional(fields, "description", DefinitionHttp.ReadString));
        if (replace && (change.Name is null || change.Description is null))
            throw DefinitionHttp.Invalid("name and description are required.");
        return Ok(await (replace
            ? templates.PutMetadataAsync(DefinitionHttp.ReadSubject(Request), campaignId, change, ct)
            : templates.PatchMetadataAsync(DefinitionHttp.ReadSubject(Request), campaignId, change, ct)));
    }

    private async Task<IActionResult> ChangeData(int campaignId, JsonElement body, bool replace, CancellationToken ct)
    {
        var change = ReadTemplateData(WritableObjectReader.Parse(body), replace);
        var data = await (replace
            ? templates.PutDataAsync(DefinitionHttp.ReadSubject(Request), campaignId, change, ct)
            : templates.PatchDataAsync(DefinitionHttp.ReadSubject(Request), campaignId, change, ct));
        return Ok(Project(data));
    }

    private static TemplateDataChange ReadTemplateData(WritableFields fields, bool replace)
    {
        DefinitionHttp.EnsureFields(fields, "baseFields", "virtualFields");
        var bases = DefinitionHttp.Optional(fields, "baseFields", ReadBaseFields);
        var virtuals = DefinitionHttp.Optional(fields, "virtualFields", ReadVirtualFields);
        if (replace && (bases is null || virtuals is null))
            throw DefinitionHttp.Invalid("baseFields and virtualFields are required.");
        return new TemplateDataChange(bases, virtuals);
    }

    private static BaseDefinition[] ReadBaseFields(WritableFieldValue value) =>
        DefinitionHttp.ReadArray(value).Select(item =>
        {
            var fields = DefinitionHttp.ReadObject(item);
            DefinitionHttp.EnsureFields(fields, "key", "title", "description", "valueType", "value", "options");
            var key = DefinitionHttp.Required(fields, "key", DefinitionHttp.ReadString);
            var title = DefinitionHttp.Required(fields, "title", DefinitionHttp.ReadString);
            var description = DefinitionHttp.Required(fields, "description", DefinitionHttp.ReadString);
            var type = DefinitionHttp.Required(fields, "valueType", DefinitionHttp.ReadEnum<ValueType>);
            var jsonValue = DefinitionHttp.Required(fields, "value", field =>
                field.Kind != WritableFieldValueKind.Null ? field.JsonValue : throw DefinitionHttp.Invalid("'value' must not be null."));
            var options = DefinitionHttp.Required(fields, "options", ReadOptions);
            return new BaseDefinition(key, title, description, type, jsonValue, options);
        }).ToArray();

    private static ChoiceOption[] ReadOptions(WritableFieldValue value) =>
        DefinitionHttp.ReadArray(value).Select(item =>
        {
            var fields = DefinitionHttp.ReadObject(item);
            DefinitionHttp.EnsureFields(fields, "optionKey", "title");
            return new ChoiceOption(
                DefinitionHttp.Required(fields, "optionKey", DefinitionHttp.ReadString),
                DefinitionHttp.Required(fields, "title", DefinitionHttp.ReadString));
        }).ToArray();

    private static VirtualDefinition[] ReadVirtualFields(WritableFieldValue value) =>
        DefinitionHttp.ReadArray(value).Select(item =>
        {
            var fields = DefinitionHttp.ReadObject(item);
            DefinitionHttp.EnsureFields(fields, "key", "title", "description", "resultType", "formulaId", "bindings");
            var key = DefinitionHttp.Required(fields, "key", DefinitionHttp.ReadString);
            var title = DefinitionHttp.Required(fields, "title", DefinitionHttp.ReadString);
            var description = DefinitionHttp.Required(fields, "description", DefinitionHttp.ReadString);
            var resultType = DefinitionHttp.Required(fields, "resultType", DefinitionHttp.ReadEnum<NumericResultType>);
            var formulaId = DefinitionHttp.Required(fields, "formulaId",
                field => DefinitionHttp.ParseId(DefinitionHttp.ReadString(field)));
            var bindingFields = DefinitionHttp.Required(fields, "bindings", DefinitionHttp.ReadObject);
            var bindings = new Dictionary<string, FieldSource>(StringComparer.Ordinal);
            foreach (var pair in bindingFields.Values)
                bindings.Add(pair.Key, DefinitionHttp.ReadFieldSource(pair.Value));
            return new VirtualDefinition(key, title, description, resultType, formulaId, bindings);
        }).ToArray();

    private static TemplateDataResponse Project(TemplateData data) =>
        new(data.BaseFields.Select(field => new BaseFieldResponse(
                field.Key, field.Title, field.Description, field.ValueType, field.Value, field.Options))
            .ToArray(), data.VirtualFields);

    private sealed record TemplateResponse(int CampaignId, string Name, string Description, TemplateDataResponse Data);
    private sealed record TemplateDataResponse(BaseFieldResponse[] BaseFields, VirtualDefinition[] VirtualFields);
    private sealed record BaseFieldResponse(string Key, string Title, string Description, ValueType ValueType, JsonElement Value, ChoiceOption[] Options);
}
