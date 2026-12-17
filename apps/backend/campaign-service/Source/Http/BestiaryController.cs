using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/bestiary")]
public sealed class BestiaryController(BestiaryService bestiary, BestiaryGenerationService generation) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<BestiaryCreatureDto>>> List(int campaignId, CancellationToken ct) =>
        Ok(await bestiary.ListAsync(ReadSubject(), campaignId, ct));

    [HttpPost]
    public async Task<IActionResult> Create(int campaignId, [FromBody] BestiaryCreateRequest request, CancellationToken ct)
    {
        var (creature, _) = await bestiary.CreateAsync(ReadSubject(), campaignId, request, ct);
        return Created($"/api/campaigns/{campaignId}/bestiary/{creature.Id}", creature);
    }

    [HttpPost("commands")]
    public async Task<IActionResult> Command(int campaignId, [FromBody] BestiaryCommandRequest request, CancellationToken ct)
    {
        var result = await generation.CreateAsync(ReadSubject(), campaignId, request, ct);
        return Created($"/api/campaigns/{campaignId}/characters/{result.Id}", result);
    }

    [HttpGet("{id:guid}/content")]
    public async Task<ActionResult<CharacterContentEnvelope>> GetContent(int campaignId, Guid id, CancellationToken ct) =>
        Ok(await bestiary.GetContentAsync(ReadSubject(), campaignId, id, ct));

    [HttpPut("{id:guid}/content")]
    public async Task<ActionResult<CharacterContentEnvelope>> PutContent(int campaignId, Guid id, [FromBody] CharacterContentRequest request, CancellationToken ct) =>
        Ok(await bestiary.PutContentAsync(ReadSubject(), campaignId, id, request, ct));

    [HttpDelete("{id:guid}/content")]
    public async Task<ActionResult<CharacterContentEnvelope>> DeleteContent(int campaignId, Guid id, [FromQuery, System.ComponentModel.DataAnnotations.Required, System.ComponentModel.DataAnnotations.Range(1, long.MaxValue)] long? expectedRevision, CancellationToken ct) =>
        Ok(await bestiary.DeleteContentAsync(ReadSubject(), campaignId, id, expectedRevision!.Value, ct));

    [HttpGet("{id:guid}/sheet")]
    public async Task<ActionResult<BestiarySheetEnvelope>> GetSheet(int campaignId, Guid id, CancellationToken ct) =>
        Ok(await bestiary.GetSheetAsync(ReadSubject(), campaignId, id, ct));

    [HttpPut("{id:guid}/base-values/{fieldId:guid}")]
    public async Task<ActionResult<BestiarySheetEnvelope>> SetField(int campaignId, Guid id, Guid fieldId, [FromBody] BestiaryFieldRequest request, CancellationToken ct) =>
        Ok(await bestiary.SetFieldAsync(ReadSubject(), campaignId, id, fieldId, request, ct));

    [HttpDelete("{id:guid}/base-values/{fieldId:guid}")]
    public async Task<ActionResult<BestiarySheetEnvelope>> DeleteField(int campaignId, Guid id, Guid fieldId, [FromQuery, System.ComponentModel.DataAnnotations.Required, System.ComponentModel.DataAnnotations.Range(1, long.MaxValue)] long? expectedRevision, CancellationToken ct) =>
        Ok(await bestiary.DeleteFieldAsync(ReadSubject(), campaignId, id, fieldId, expectedRevision!.Value, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<BestiaryCreatureDto>> Get(int campaignId, Guid id, CancellationToken ct) =>
        Ok(await bestiary.GetAsync(ReadSubject(), campaignId, id, ct));

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<BestiaryCreatureDto>> Rename(int campaignId, Guid id, [FromBody] BestiaryRenameRequest request, CancellationToken ct) =>
        Ok(await bestiary.RenameAsync(ReadSubject(), campaignId, id, request, ct));

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(int campaignId, Guid id, [FromQuery, System.ComponentModel.DataAnnotations.Required, System.ComponentModel.DataAnnotations.Range(1, long.MaxValue)] long? expectedRevision, CancellationToken ct)
    {
        await bestiary.DeleteAsync(ReadSubject(), campaignId, id, expectedRevision!.Value, ct);
        return NoContent();
    }

    private Subject? ReadSubject() => SubjectReader.Parse(Request.Headers["X-Subject"].FirstOrDefault());
}
