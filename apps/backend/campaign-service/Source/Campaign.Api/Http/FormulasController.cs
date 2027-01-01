using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/system/formulas")]
public sealed class FormulasController(FormulaApplicationService formulas) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(int campaignId, CancellationToken cancellationToken)
    {
        var query = DefinitionHttp.ReadNamedListQuery(Request.Query);
        var result = await formulas.ListAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            query, cancellationToken);
        return DefinitionHttp.Page(Response, query, result);
    }

    [HttpPost]
    [Consumes("application/json")]
    public async Task<IActionResult> Create(int campaignId, [FromBody] JsonElement body, CancellationToken cancellationToken)
    {
        var fields = WritableObjectReader.Parse(body);
        DefinitionHttp.EnsureFields(fields, "name", "data");
        var name = DefinitionHttp.Required(fields, "name", DefinitionHttp.ReadString);
        var content = ReadData(DefinitionHttp.Required(fields, "data", DefinitionHttp.ReadObject), true);
        var result = await formulas.CreateAsync(DefinitionHttp.ReadSubject(Request), campaignId, name,
            new FormulaContent(content.Expression!, content.Parameters!), cancellationToken);
        var response = Project(result);
        return Created($"/api/campaigns/{campaignId}/system/formulas/{result.Metadata.Id:D}", response);
    }

    [HttpGet("{formulaId:guid}")]
    public async Task<IActionResult> Get(int campaignId, [FromRoute] string formulaId, CancellationToken cancellationToken) =>
        Ok(Project(await formulas.GetAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            DefinitionHttp.ParseId(formulaId), cancellationToken)));

    [HttpPut("{formulaId:guid}")]
    [Consumes("application/json")]
    public Task<IActionResult> PutMetadata(int campaignId, [FromRoute] string formulaId, [FromBody] JsonElement body, CancellationToken ct) =>
        ChangeMetadata(campaignId, formulaId, body, true, ct);

    [HttpPatch("{formulaId:guid}")]
    [Consumes("application/merge-patch+json")]
    public Task<IActionResult> PatchMetadata(int campaignId, [FromRoute] string formulaId, [FromBody] JsonElement body, CancellationToken ct) =>
        ChangeMetadata(campaignId, formulaId, body, false, ct);

    [HttpDelete("{formulaId:guid}")]
    public async Task<IActionResult> Delete(int campaignId, [FromRoute] string formulaId, CancellationToken cancellationToken)
    {
        await formulas.DeleteAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            DefinitionHttp.ParseId(formulaId), cancellationToken);
        return NoContent();
    }

    [HttpPut("{formulaId:guid}/data")]
    [Consumes("application/json")]
    public Task<IActionResult> PutData(int campaignId, [FromRoute] string formulaId, [FromBody] JsonElement body, CancellationToken ct) =>
        ChangeData(campaignId, formulaId, body, true, ct);

    [HttpPatch("{formulaId:guid}/data")]
    [Consumes("application/merge-patch+json")]
    public Task<IActionResult> PatchData(int campaignId, [FromRoute] string formulaId, [FromBody] JsonElement body, CancellationToken ct) =>
        ChangeData(campaignId, formulaId, body, false, ct);

    private async Task<IActionResult> ChangeMetadata(int campaignId, string formulaId, JsonElement body, bool replace, CancellationToken ct)
    {
        var fields = WritableObjectReader.Parse(body);
        DefinitionHttp.EnsureFields(fields, "name");
        var change = new FormulaMetadataChange(DefinitionHttp.Optional(fields, "name", DefinitionHttp.ReadString));
        if (replace && change.Name is null) throw DefinitionHttp.Invalid("name is required.");
        var id = DefinitionHttp.ParseId(formulaId);
        return Ok(await (replace
            ? formulas.PutMetadataAsync(DefinitionHttp.ReadSubject(Request), campaignId, id, change, ct)
            : formulas.PatchMetadataAsync(DefinitionHttp.ReadSubject(Request), campaignId, id, change, ct)));
    }

    private async Task<IActionResult> ChangeData(int campaignId, string formulaId, JsonElement body, bool replace, CancellationToken ct)
    {
        var change = ReadData(WritableObjectReader.Parse(body), replace);
        var content = await (replace
            ? formulas.PutDataAsync(DefinitionHttp.ReadSubject(Request), campaignId, DefinitionHttp.ParseId(formulaId), change, ct)
            : formulas.PatchDataAsync(DefinitionHttp.ReadSubject(Request), campaignId, DefinitionHttp.ParseId(formulaId), change, ct));
        return Ok(content);
    }

    private static FormulaDataChange ReadData(WritableFields fields, bool replace)
    {
        DefinitionHttp.EnsureFields(fields, "expression", "parameters");
        var expression = DefinitionHttp.Optional(fields, "expression", DefinitionHttp.ReadString);
        var parameters = DefinitionHttp.Optional(fields, "parameters", ReadParameters);
        if (replace && (expression is null || parameters is null))
            throw DefinitionHttp.Invalid("expression and parameters are required.");
        return new FormulaDataChange(expression, parameters);
    }

    private static string[] ReadParameters(WritableFieldValue value)
    {
        var items = DefinitionHttp.ReadArray(value);
        var result = new string[items.Count];
        for (var index = 0; index < items.Count; index++)
            result[index] = DefinitionHttp.ReadString(items[index]);
        return result;
    }

    private static FormulaResponse Project(FormulaResult result) =>
        new(result.Metadata.Id, result.Metadata.CampaignId, result.Metadata.Name, result.Data);

    private sealed record FormulaResponse(Guid Id, int CampaignId, string Name, FormulaContent Data);
}
