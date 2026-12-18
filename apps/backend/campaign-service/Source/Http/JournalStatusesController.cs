using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Journal;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/chronology/statuses")]
public sealed class JournalStatusesController(JournalService journal) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<JournalStatusDto>>> List(int campaignId, CancellationToken ct) =>
        Ok(await journal.ListStatusesAsync(ReadSubject(), campaignId, ct));

    [HttpPost]
    public async Task<IActionResult> Create(int campaignId, [FromBody] StrictJournalStatusCreateRequest request, CancellationToken ct)
    {
        var status = await journal.CreateStatusAsync(ReadSubject(), campaignId, request, ct);
        return Created($"/api/campaigns/{campaignId}/chronology/statuses/{status.Id}", status);
    }

    [HttpGet("{statusId:guid}")]
    public async Task<ActionResult<JournalStatusDto>> Get(int campaignId, Guid statusId, CancellationToken ct) =>
        Ok(await journal.GetStatusAsync(ReadSubject(), campaignId, statusId, ct));

    [HttpPut("{statusId:guid}")]
    public async Task<ActionResult<JournalStatusDto>> Update(int campaignId, Guid statusId, [FromBody] StrictJournalStatusUpdateRequest request, CancellationToken ct) =>
        Ok(await journal.UpdateStatusAsync(ReadSubject(), campaignId, statusId, request, ct));

    [HttpDelete("{statusId:guid}")]
    public async Task<IActionResult> Delete(int campaignId, Guid statusId, [FromQuery] long expectedRevision, CancellationToken ct)
    {
        await journal.DeleteStatusAsync(ReadSubject(), campaignId, statusId, expectedRevision, ct);
        return NoContent();
    }

    private Subject? ReadSubject() => SubjectReader.Parse(Request.Headers["X-Subject"].FirstOrDefault());
}
