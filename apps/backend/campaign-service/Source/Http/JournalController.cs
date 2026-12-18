using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Journal;
using System.ComponentModel.DataAnnotations;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/chronology/records")]
public sealed class JournalController(JournalService journal) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<JournalSummaryDto>>> List(int campaignId, [FromQuery] Guid? characterId, [FromQuery] JournalKind? kind, [FromQuery] bool? closed, CancellationToken ct) =>
        Ok(await journal.ListAsync(ReadSubject(), campaignId, characterId, kind, closed, ct));

    [HttpGet("due")]
    public async Task<ActionResult<JournalDueDto>> Due(
        int campaignId,
        [FromQuery] Guid? characterId,
        [FromQuery, Range(1, int.MaxValue)] int year,
        [FromQuery, Range(1, int.MaxValue)] int month,
        [FromQuery, Range(1, 9007199254740991)] long calendarRevision,
        CancellationToken ct) =>
        Ok(await journal.ListDueAsync(ReadSubject(), campaignId, characterId, year, month, calendarRevision, ct));

    [HttpPost]
    public async Task<IActionResult> Create(int campaignId, [FromQuery] Guid? characterId, [FromBody] StrictJournalCreateRequest request, CancellationToken ct)
    {
        var record = await journal.CreateAsync(ReadSubject(), campaignId, characterId, request, ct);
        var location = $"/api/campaigns/{campaignId}/chronology/records/{record.Id}" + (characterId is null ? "" : $"?characterId={characterId}");
        return Created(location, record);
    }

    [HttpGet("{recordId:guid}")]
    public async Task<ActionResult<JournalRecordDto>> Get(int campaignId, Guid recordId, [FromQuery] Guid? characterId, CancellationToken ct) =>
        Ok(await journal.GetAsync(ReadSubject(), campaignId, recordId, characterId, ct));

    [HttpPatch("{recordId:guid}")]
    public async Task<IActionResult> Patch(int campaignId, Guid recordId, [FromQuery] Guid? characterId, [FromBody] StrictJournalPatchRequest request, CancellationToken ct)
    {
        var result = await journal.PatchAsync(ReadSubject(), campaignId, recordId, characterId, request, ct);
        if (result == JournalWriteResult.ScopeLost) return NoContent();
        return Ok(await journal.GetAsync(ReadSubject(), campaignId, recordId, characterId, ct));
    }

    [HttpDelete("{recordId:guid}")]
    public async Task<IActionResult> Delete(int campaignId, Guid recordId, [FromQuery] Guid? characterId, [FromQuery] long expectedRevision, CancellationToken ct)
    {
        await journal.DeleteAsync(ReadSubject(), campaignId, recordId, characterId, expectedRevision, ct);
        return NoContent();
    }

    private Subject? ReadSubject() => SubjectReader.Parse(Request.Headers["X-Subject"].FirstOrDefault());
}
