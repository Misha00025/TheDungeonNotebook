using Microsoft.AspNetCore.Mvc;
using System.ComponentModel.DataAnnotations;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Calendar;
using Tdn.Campaigns.Journal;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/chronology")]
public sealed class CalendarController(CalendarService calendar, JournalCalendarCoordinator journalCalendar) : ControllerBase
{
    [HttpGet("calendar")]
    public async Task<ActionResult<CalendarReadDto>> Get(int campaignId, CancellationToken ct) =>
        Ok(await calendar.GetAsync(ReadSubject(), campaignId, ct));

    [HttpPost("calendar")]
    public async Task<IActionResult> Create(int campaignId, [FromBody] CalendarCreateRequest request, CancellationToken ct)
    {
        var state = await calendar.CreateAsync(ReadSubject(), campaignId, request, ct);
        return Created($"/api/campaigns/{campaignId}/chronology/calendar", state);
    }

    [HttpPut("calendar")]
    public async Task<ActionResult<CalendarState>> Replace(int campaignId, [FromBody] CalendarReplaceRequest request, CancellationToken ct) =>
        Ok(await journalCalendar.ReplaceRulesAsync(ReadSubject(), campaignId, request, ct));

    [HttpDelete("calendar")]
    public async Task<IActionResult> Delete(int campaignId, [FromQuery, Range(1, 9007199254740991)] long expectedRevision, CancellationToken ct)
    {
        await journalCalendar.DeleteAsync(ReadSubject(), campaignId, expectedRevision, ct);
        return NoContent();
    }

    [HttpGet("calendar/month")]
    public async Task<ActionResult<CalendarMonthView>> Month(int campaignId, [FromQuery, Range(1, int.MaxValue)] int year, [FromQuery, Range(1, int.MaxValue)] int month, CancellationToken ct) =>
        Ok(await calendar.GetMonthAsync(ReadSubject(), campaignId, year, month, ct));

    [HttpPut("day")]
    public async Task<ActionResult<CalendarState>> SetDay(int campaignId, [FromBody] CalendarSetDayRequest request, CancellationToken ct) =>
        Ok(await calendar.SetDateAsync(ReadSubject(), campaignId, request, ct));

    [HttpPost("day/commands")]
    public async Task<ActionResult<CalendarState>> Shift(int campaignId, [FromBody] CalendarShiftRequest request, CancellationToken ct) =>
        Ok(await calendar.ShiftAsync(ReadSubject(), campaignId, request, ct));

    private Subject? ReadSubject() => SubjectReader.Parse(Request.Headers["X-Subject"].FirstOrDefault());
}
