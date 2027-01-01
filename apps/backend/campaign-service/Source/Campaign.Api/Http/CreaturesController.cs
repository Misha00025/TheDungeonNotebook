using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/catalog/creatures")]
public sealed class CreaturesController(CreatureApplicationService creatures, SheetEditingService editing, SheetReadService sheets)
    : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(int campaignId, CancellationToken ct)
    {
        var query = DefinitionHttp.ReadNamedListQuery(Request.Query);
        var result = await creatures.ListAsync(DefinitionHttp.ReadSubject(Request), campaignId, query, ct);
        return DefinitionHttp.Page(Response, query, result);
    }

    [HttpPost]
    [Consumes("application/json")]
    public async Task<IActionResult> Create(int campaignId, [FromBody] JsonElement body, CancellationToken ct)
    {
        var fields = WritableObjectReader.Parse(body);
        DefinitionHttp.EnsureFields(fields, "name", "description");
        var (name, description) = SheetHttp.ReadNameDescription(fields, replace: false);
        var result = await creatures.CreateAsync(
            DefinitionHttp.ReadSubject(Request), campaignId, new CreatureCreate(name, description), ct);
        return Created($"/api/campaigns/{campaignId}/catalog/creatures/{result.Metadata.Id:D}",
            SheetHttp.Project(result));
    }

    [HttpGet("{creatureId:guid}")]
    public async Task<IActionResult> Get(int campaignId, [FromRoute] string creatureId, CancellationToken ct) =>
        Ok(SheetHttp.Project(await creatures.GetAsync(
            DefinitionHttp.ReadSubject(Request), campaignId, DefinitionHttp.ParseId(creatureId), ct)));

    [HttpPut("{creatureId:guid}")]
    [Consumes("application/json")]
    public async Task<IActionResult> Put(
        int campaignId, [FromRoute] string creatureId, [FromBody] JsonElement body, CancellationToken ct)
    {
        var fields = WritableObjectReader.Parse(body);
        DefinitionHttp.EnsureFields(fields, "name", "description");
        var (name, description) = SheetHttp.ReadNameDescription(fields, replace: true);
        return Ok(await creatures.PutAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            DefinitionHttp.ParseId(creatureId), new CreatureUpdate(name, description), ct));
    }

    [HttpPatch("{creatureId:guid}")]
    [Consumes("application/merge-patch+json")]
    public async Task<IActionResult> Patch(
        int campaignId, [FromRoute] string creatureId, [FromBody] JsonElement body, CancellationToken ct)
    {
        var fields = WritableObjectReader.Parse(body);
        DefinitionHttp.EnsureFields(fields, "name", "description");
        var (name, description) = SheetHttp.ReadNameDescription(fields, replace: false, partial: true);
        return Ok(await creatures.PatchAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            DefinitionHttp.ParseId(creatureId), new CreatureUpdate(name, description), ct));
    }

    [HttpDelete("{creatureId:guid}")]
    public async Task<IActionResult> Delete(int campaignId, [FromRoute] string creatureId, CancellationToken ct)
    {
        await creatures.DeleteAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            DefinitionHttp.ParseId(creatureId), ct);
        return NoContent();
    }

    [HttpGet("{creatureId:guid}/content")]
    public Task<IActionResult> GetContent(int campaignId, [FromRoute] string creatureId, CancellationToken ct) =>
        SheetHttp.GetContentAsync(editing, SheetOwner.Creature, campaignId,
            DefinitionHttp.ParseId(creatureId), Request, ct);

    [HttpPut("{creatureId:guid}/content")]
    [Consumes("text/markdown")]
    public Task<IActionResult> PutContent(int campaignId, [FromRoute] string creatureId, CancellationToken ct) =>
        SheetHttp.PutContentAsync(editing, SheetOwner.Creature, campaignId,
            DefinitionHttp.ParseId(creatureId), Request, ct);

    [HttpPatch("{creatureId:guid}/fields")]
    [Consumes("application/merge-patch+json")]
    public Task<IActionResult> PatchFields(
        int campaignId, [FromRoute] string creatureId, [FromBody] JsonElement body, CancellationToken ct) =>
        SheetHttp.PatchFieldsAsync(editing, SheetOwner.Creature, campaignId,
            DefinitionHttp.ParseId(creatureId), body, Request, ct);

    [HttpGet("{creatureId:guid}/sheet")]
    public async Task<IActionResult> Sheet(int campaignId, [FromRoute] string creatureId, CancellationToken ct) =>
        Ok(SheetHttp.ProjectCreatureSheet(await sheets.GetCreatureAsync(
            DefinitionHttp.ReadSubject(Request), campaignId, DefinitionHttp.ParseId(creatureId), ct)));
}
