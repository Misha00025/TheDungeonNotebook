using System.Globalization;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Calendars;
using Tdn.Campaigns.Calendars.V1;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/calendar")]
public sealed class CampaignCalendarController(CampaignCalendarApplicationService calendar) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(int campaignId, CancellationToken cancellationToken) =>
        Ok(new { calendar = await calendar.GetAsync(campaignId, ReadSubject(), cancellationToken) });

    [HttpPost]
    [Consumes("application/json")]
    public async Task<IActionResult> Create(
        int campaignId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken)
    {
        var state = await calendar.CreateAsync(
            campaignId,
            ReadSubject(),
            WritableObjectReader.Parse(body),
            cancellationToken);
        return Created($"/api/campaigns/{campaignId}/calendar", state);
    }

    [HttpPut]
    [Consumes("application/json")]
    public async Task<ActionResult<CalendarState>> Put(
        int campaignId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(await calendar.PutAsync(campaignId, ReadSubject(), WritableObjectReader.Parse(body), cancellationToken));

    [HttpPatch]
    [Consumes("application/merge-patch+json")]
    public async Task<ActionResult<CalendarState>> Patch(
        int campaignId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(await calendar.PatchAsync(campaignId, ReadSubject(), WritableObjectReader.Parse(body), cancellationToken));

    [HttpDelete]
    public async Task<IActionResult> Delete(int campaignId, CancellationToken cancellationToken)
    {
        await calendar.DeleteAsync(campaignId, ReadSubject(), cancellationToken);
        return NoContent();
    }

    [HttpGet("month")]
    public async Task<ActionResult<CalendarMonthProjection>> Month(
        int campaignId,
        [FromQuery] string? year,
        [FromQuery] string? month,
        CancellationToken cancellationToken)
    {
        if (!int.TryParse(year, NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsedYear) ||
            !int.TryParse(month, NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsedMonth) ||
            parsedYear < 1 ||
            parsedMonth < 1)
            throw new CampaignApiInputException("invalid_calendar_month", "year and month must be positive Int32 values.");
        return Ok(await calendar.GetMonthAsync(
            campaignId,
            ReadSubject(),
            parsedYear,
            parsedMonth,
            cancellationToken));
    }

    [HttpPost("commands")]
    [Consumes("application/json")]
    public async Task<ActionResult<CalendarState>> Command(
        int campaignId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(await calendar.ShiftAsync(campaignId, ReadSubject(), WritableObjectReader.Parse(body), cancellationToken));

    private Subject? ReadSubject() => SubjectReader.Parse(Request.Headers["X-Subject"]);
}
