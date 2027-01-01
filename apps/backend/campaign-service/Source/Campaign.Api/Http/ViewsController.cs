using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Views;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/system/views")]
public sealed class ViewsController(ViewApplicationService views) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(int campaignId, CancellationToken cancellationToken)
    {
        var query = DefinitionHttp.ReadNamedListQuery(Request.Query);
        var result = await views.ListAsync(DefinitionHttp.ReadSubject(Request), campaignId, query, cancellationToken);
        return DefinitionHttp.Page(Response, query, result);
    }

    [HttpPost]
    [Consumes("application/json")]
    public async Task<IActionResult> Create(int campaignId, [FromBody] JsonElement body, CancellationToken cancellationToken)
    {
        var name = ReadName(WritableObjectReader.Parse(body));
        var result = await views.CreateAsync(DefinitionHttp.ReadSubject(Request), campaignId, name, cancellationToken);
        return Created($"/api/campaigns/{campaignId}/system/views/{result.Metadata.Id:D}", Project(result));
    }

    [HttpGet("{viewId:guid}")]
    public async Task<IActionResult> Get(int campaignId, [FromRoute] string viewId, CancellationToken cancellationToken) =>
        Ok(Project(await views.GetAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            DefinitionHttp.ParseId(viewId), cancellationToken)));

    [HttpPut("{viewId:guid}")]
    [Consumes("application/json")]
    public async Task<IActionResult> PutMetadata(
        int campaignId, [FromRoute] string viewId, [FromBody] JsonElement body, CancellationToken cancellationToken) =>
        Ok(await views.PutMetadataAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            DefinitionHttp.ParseId(viewId), ReadName(WritableObjectReader.Parse(body)), cancellationToken));

    [HttpPatch("{viewId:guid}")]
    [Consumes("application/merge-patch+json")]
    public async Task<IActionResult> PatchMetadata(
        int campaignId, [FromRoute] string viewId, [FromBody] JsonElement body, CancellationToken cancellationToken)
    {
        var fields = WritableObjectReader.Parse(body);
        var name = fields.Values.Count == 0 ? null : ReadName(fields);
        return Ok(await views.PatchMetadataAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            DefinitionHttp.ParseId(viewId), name, cancellationToken));
    }

    [HttpDelete("{viewId:guid}")]
    public async Task<IActionResult> Delete(int campaignId, [FromRoute] string viewId, CancellationToken cancellationToken)
    {
        await views.DeleteAsync(DefinitionHttp.ReadSubject(Request), campaignId, DefinitionHttp.ParseId(viewId), cancellationToken);
        return NoContent();
    }

    [HttpPut("{viewId:guid}/data")]
    [Consumes("application/json")]
    public async Task<IActionResult> PutData(
        int campaignId, [FromRoute] string viewId, [FromBody] JsonElement body, CancellationToken cancellationToken) =>
        Ok(await views.PutDataAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            DefinitionHttp.ParseId(viewId), ReadData(WritableObjectReader.Parse(body)), cancellationToken));

    [HttpPatch("{viewId:guid}/data")]
    [Consumes("application/merge-patch+json")]
    public async Task<IActionResult> PatchData(
        int campaignId, [FromRoute] string viewId, [FromBody] JsonElement body, CancellationToken cancellationToken)
    {
        var fields = WritableObjectReader.Parse(body);
        var data = fields.Values.Count == 0 ? null : ReadData(fields);
        return Ok(await views.PatchDataAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            DefinitionHttp.ParseId(viewId), data, cancellationToken));
    }

    internal static ViewResponse Project(ViewFull view) =>
        new(view.Metadata.Id, view.Metadata.CampaignId, view.Metadata.Name, view.Data);

    private static string ReadName(WritableFields fields)
    {
        DefinitionHttp.EnsureFields(fields, "name");
        return DefinitionHttp.Required(fields, "name", DefinitionHttp.ReadString);
    }

    private static ViewData ReadData(WritableFields fields)
    {
        DefinitionHttp.EnsureFields(fields, "roots");
        return new ViewData(DefinitionHttp.ReadArray(
            DefinitionHttp.Required(fields, "roots", value => value)).Select(ReadLayout).ToArray());
    }

    private static Layout ReadLayout(WritableFieldValue value)
    {
        var fields = DefinitionHttp.ReadObject(value);
        DefinitionHttp.EnsureFields(fields, "kind", "nodeKey", "title", "params", "children");
        var kind = DefinitionHttp.Required(fields, "kind", value => value);
        if (kind.Kind != WritableFieldValueKind.String || kind.StringValue != "layout")
            throw new CampaignApiInputException("invalid_view", "Only layout nodes are supported.");
        if (!fields.Values.TryGetValue("params", out var parameters))
            throw DefinitionHttp.Invalid("'params' is required.");
        return new Layout(
            DefinitionHttp.Required(fields, "nodeKey", DefinitionHttp.ReadString),
            DefinitionHttp.Required(fields, "title", DefinitionHttp.ReadString),
            parameters.JsonValue,
            DefinitionHttp.ReadArray(DefinitionHttp.Required(fields, "children", value => value))
                .Select(ReadLayout).ToArray());
    }

    public sealed record ViewResponse(Guid Id, int CampaignId, string Name, ViewData Data);
}
