using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/characters")]
public sealed class CharactersController(
    CharacterApplicationService characters,
    SheetEditingService editing,
    SheetReadService sheets,
    BestiaryGenerationService generation) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(int campaignId, CancellationToken ct)
    {
        var query = DefinitionHttp.ReadNamedListQuery(Request.Query, allowImportance: true);
        var importanceText = DefinitionHttp.ReadQueryValue(Request.Query, "importance");
        Importance? importance = importanceText is null ? null : DefinitionHttp.ParseEnum<Importance>(importanceText);
        var result = await characters.ListAsync(
            DefinitionHttp.ReadSubject(Request), campaignId, query, importance, ct);
        return DefinitionHttp.Page(Response, query, result);
    }

    [HttpPost]
    [Consumes("application/json")]
    public async Task<IActionResult> Create(int campaignId, [FromBody] JsonElement body, CancellationToken ct)
    {
        var fields = WritableObjectReader.Parse(body);
        DefinitionHttp.EnsureFields(fields, "name", "description", "importance");
        var (name, description) = SheetHttp.ReadNameDescription(fields, replace: false);
        var result = await characters.CreateAsync(
            DefinitionHttp.ReadSubject(Request), campaignId,
            new CharacterCreate(name, description, SheetHttp.ReadImportance(fields)), ct);
        return CreatedCharacter(result);
    }

    [HttpGet("settings")]
    public async Task<IActionResult> GetSettings(int campaignId, CancellationToken ct) =>
        Ok(await characters.GetSettingsAsync(DefinitionHttp.ReadSubject(Request), campaignId, ct));

    [HttpPut("settings")]
    [Consumes("application/json")]
    public Task<IActionResult> PutSettings(int campaignId, [FromBody] JsonElement body, CancellationToken ct) =>
        ChangeSettingsAsync(campaignId, body, replace: true, ct);

    [HttpPatch("settings")]
    [Consumes("application/merge-patch+json")]
    public Task<IActionResult> PatchSettings(int campaignId, [FromBody] JsonElement body, CancellationToken ct) =>
        ChangeSettingsAsync(campaignId, body, replace: false, ct);

    private async Task<IActionResult> ChangeSettingsAsync(
        int campaignId, JsonElement body, bool replace, CancellationToken ct)
    {
        var fields = WritableObjectReader.Parse(body);
        DefinitionHttp.EnsureFields(fields, "defaultImportance");
        var importance = SheetHttp.ReadImportance(fields, "defaultImportance");
        var result = replace
            ? await characters.PutSettingsAsync(DefinitionHttp.ReadSubject(Request), campaignId, importance, ct)
            : await characters.PatchSettingsAsync(DefinitionHttp.ReadSubject(Request), campaignId, importance, ct);
        return Ok(result);
    }

    [HttpPost("commands")]
    [Consumes("application/json")]
    public async Task<IActionResult> CreateFromCreature(int campaignId, [FromBody] JsonElement body, CancellationToken ct)
    {
        var fields = WritableObjectReader.Parse(body);
        DefinitionHttp.EnsureFields(fields, "command", "creatureId", "name", "importance", "requestId");
        var command = DefinitionHttp.Required(fields, "command", DefinitionHttp.ReadString);
        if (command != "createFromCreature")
            throw DefinitionHttp.Invalid("command must be createFromCreature.");
        var creatureId = DefinitionHttp.ParseId(
            DefinitionHttp.Required(fields, "creatureId", DefinitionHttp.ReadString));
        var name = DefinitionHttp.Required(fields, "name", DefinitionHttp.ReadString);
        Guid? requestId = fields.Values.ContainsKey("requestId")
            ? DefinitionHttp.ParseId(DefinitionHttp.Required(fields, "requestId", DefinitionHttp.ReadString))
            : null;
        var result = await generation.CreateAsync(
            DefinitionHttp.ReadSubject(Request), campaignId,
            new GenerateCharacter(creatureId, name, SheetHttp.ReadImportance(fields)), requestId, ct);
        return CreatedCharacter(result);
    }

    [HttpGet("{characterId:guid}")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Get(int campaignId, [FromRoute] string characterId, CancellationToken ct) =>
        Ok(SheetHttp.Project(await characters.GetAsync(
            DefinitionHttp.ReadSubject(Request), campaignId, DefinitionHttp.ParseId(characterId), ct)));

    [HttpPut("{characterId:guid}")]
    [Consumes("application/json")]
    public async Task<IActionResult> Put(
        int campaignId, [FromRoute] string characterId, [FromBody] JsonElement body, CancellationToken ct)
    {
        var fields = WritableObjectReader.Parse(body);
        DefinitionHttp.EnsureFields(fields, "name", "description", "importance");
        var (name, description) = SheetHttp.ReadNameDescription(fields, replace: true);
        var importance = DefinitionHttp.Required(fields, "importance", DefinitionHttp.ReadEnum<Importance>);
        return Ok(await characters.PutAsync(
            DefinitionHttp.ReadSubject(Request), campaignId, DefinitionHttp.ParseId(characterId),
            new CharacterUpdate(name, description, importance), ct));
    }

    [HttpPatch("{characterId:guid}")]
    [Consumes("application/merge-patch+json")]
    public async Task<IActionResult> Patch(
        int campaignId, [FromRoute] string characterId, [FromBody] JsonElement body, CancellationToken ct)
    {
        var fields = WritableObjectReader.Parse(body);
        DefinitionHttp.EnsureFields(fields, "name", "description", "importance");
        var (name, description) = SheetHttp.ReadNameDescription(fields, replace: false, partial: true);
        return Ok(await characters.PatchAsync(
            DefinitionHttp.ReadSubject(Request), campaignId, DefinitionHttp.ParseId(characterId),
            new CharacterUpdate(name, description, SheetHttp.ReadImportance(fields)), ct));
    }

    [HttpDelete("{characterId:guid}")]
    public async Task<IActionResult> Delete(int campaignId, [FromRoute] string characterId, CancellationToken ct)
    {
        await characters.DeleteAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            DefinitionHttp.ParseId(characterId), ct);
        return NoContent();
    }

    [HttpGet("{characterId:guid}/assignments")]
    public async Task<IActionResult> Assignments(int campaignId, [FromRoute] string characterId, CancellationToken ct) =>
        Ok(await characters.ListAssignmentsAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            DefinitionHttp.ParseId(characterId), ct));

    [HttpPut("{characterId:guid}/assignments/{userId:int}")]
    [Consumes("application/json")]
    public async Task<IActionResult> PutAssignment(
        int campaignId, [FromRoute] string characterId, [FromRoute] int userId,
        [FromBody] JsonElement body, CancellationToken ct)
    {
        var fields = WritableObjectReader.Parse(body);
        DefinitionHttp.EnsureFields(fields, "canWrite");
        var canWrite = DefinitionHttp.Required(fields, "canWrite", value =>
            value.Kind == WritableFieldValueKind.Boolean
                ? value.BooleanValue!.Value
                : throw DefinitionHttp.Invalid("canWrite must be a boolean."));
        var id = DefinitionHttp.ParseId(characterId);
        var result = await characters.PutAssignmentAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            id, userId, canWrite, ct);
        return result.Created
            ? Created($"/api/campaigns/{campaignId}/characters/{id:D}/assignments/{userId}", result.Assignment)
            : Ok(result.Assignment);
    }

    [HttpDelete("{characterId:guid}/assignments/{userId:int}")]
    public async Task<IActionResult> DeleteAssignment(
        int campaignId, [FromRoute] string characterId, [FromRoute] int userId, CancellationToken ct)
    {
        await characters.DeleteAssignmentAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            DefinitionHttp.ParseId(characterId), userId, ct);
        return NoContent();
    }

    [HttpGet("{characterId:guid}/content")]
    public Task<IActionResult> GetContent(int campaignId, [FromRoute] string characterId, CancellationToken ct) =>
        SheetHttp.GetContentAsync(editing, SheetOwner.Character, campaignId,
            DefinitionHttp.ParseId(characterId), Request, ct);

    [HttpPut("{characterId:guid}/content")]
    [Consumes("text/markdown")]
    public Task<IActionResult> PutContent(int campaignId, [FromRoute] string characterId, CancellationToken ct) =>
        SheetHttp.PutContentAsync(editing, SheetOwner.Character, campaignId,
            DefinitionHttp.ParseId(characterId), Request, ct);

    [HttpPatch("{characterId:guid}/fields")]
    [Consumes("application/merge-patch+json")]
    public Task<IActionResult> PatchFields(
        int campaignId, [FromRoute] string characterId, [FromBody] JsonElement body, CancellationToken ct) =>
        SheetHttp.PatchFieldsAsync(editing, SheetOwner.Character, campaignId,
            DefinitionHttp.ParseId(characterId), body, Request, ct);

    [HttpGet("{characterId:guid}/sheet")]
    public Task<IActionResult> Sheet(int campaignId, [FromRoute] string characterId, CancellationToken ct) =>
        SheetHttp.GetCharacterSheetAsync(sheets, campaignId, DefinitionHttp.ParseId(characterId), Request, ct);

    [HttpGet("{characterId:guid}/computed-sheet")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> ComputedSheet(
        int campaignId, [FromRoute] string characterId, CancellationToken ct) =>
        Ok(await SheetHttp.GetComputedAsync(
            sheets, campaignId, DefinitionHttp.ParseId(characterId), Request, ct));

    private IActionResult CreatedCharacter(CharacterFull result) =>
        Created($"/api/campaigns/{result.Metadata.CampaignId}/characters/{result.Metadata.Id:D}",
            SheetHttp.Project(result));
}
