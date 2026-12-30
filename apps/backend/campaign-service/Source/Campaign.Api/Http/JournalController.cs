using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Journal;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/journal")]
public sealed class JournalController(JournalApplicationService journal) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<JournalRecordResponse>>> List(
        int campaignId,
        [FromQuery] Guid? characterId,
        [FromQuery] string? kind,
        [FromQuery] bool? closed,
        [FromQuery] string? search,
        [FromQuery] string? sort,
        [FromQuery] string? order,
        [FromQuery] int? offset,
        [FromQuery] int? limit,
        [FromQuery] int? year,
        [FromQuery] int? month,
        CancellationToken cancellationToken)
    {
        var result = await journal.ListAsync(
            ReadSubject(),
            campaignId,
            new JournalListQuery(characterId, kind, closed, search, sort, order, offset, limit, year, month),
            cancellationToken);
        if (offset is not null || limit is not null)
            Response.Headers["X-Total-Count"] = result.Total.ToString(CultureInfo.InvariantCulture);
        return Ok(result.Items.Select(ToMetadata).ToArray());
    }

    [HttpPost]
    [Consumes("application/json")]
    public async Task<IActionResult> Create(
        int campaignId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken)
    {
        var record = await journal.CreateAsync(
            ReadSubject(),
            campaignId,
            WritableObjectReader.Parse(body),
            cancellationToken);
        return Created(
            $"/api/campaigns/{campaignId}/journal/{record.Metadata.Id:D}",
            ToFull(record));
    }

    [HttpGet("{recordId:guid}")]
    public async Task<ActionResult<JournalRecordResponse>> Get(
        int campaignId,
        Guid recordId,
        CancellationToken cancellationToken) =>
        Ok(ToFull(await journal.GetAsync(ReadSubject(), campaignId, recordId, cancellationToken)));

    [HttpPut("{recordId:guid}")]
    [Consumes("application/json")]
    public async Task<ActionResult<JournalRecordResponse>> Put(
        int campaignId,
        Guid recordId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(ToMetadata(await journal.PutAsync(
            ReadSubject(),
            campaignId,
            recordId,
            WritableObjectReader.Parse(body),
            cancellationToken)));

    [HttpPatch("{recordId:guid}")]
    [Consumes("application/merge-patch+json")]
    public async Task<ActionResult<JournalRecordResponse>> Patch(
        int campaignId,
        Guid recordId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(ToMetadata(await journal.PatchAsync(
            ReadSubject(),
            campaignId,
            recordId,
            WritableObjectReader.Parse(body),
            cancellationToken)));

    [HttpDelete("{recordId:guid}")]
    public async Task<IActionResult> Delete(
        int campaignId,
        Guid recordId,
        CancellationToken cancellationToken)
    {
        await journal.DeleteAsync(ReadSubject(), campaignId, recordId, cancellationToken);
        return NoContent();
    }

    [HttpPut("{recordId:guid}/data")]
    [Consumes("application/json")]
    public async Task<ActionResult<JournalDataResponse>> PutData(
        int campaignId,
        Guid recordId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(new JournalDataResponse((await journal.PutDataAsync(
            ReadSubject(),
            campaignId,
            recordId,
            WritableObjectReader.Parse(body),
            cancellationToken)).Description));

    [HttpPatch("{recordId:guid}/data")]
    [Consumes("application/merge-patch+json")]
    public async Task<ActionResult<JournalDataResponse>> PatchData(
        int campaignId,
        Guid recordId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(new JournalDataResponse((await journal.PatchDataAsync(
            ReadSubject(),
            campaignId,
            recordId,
            WritableObjectReader.Parse(body),
            cancellationToken)).Description));

    [HttpPut("{recordId:guid}/participants/{side}")]
    [Consumes("application/json")]
    public async Task<IActionResult> ReplaceSide(
        int campaignId,
        Guid recordId,
        string side,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken)
    {
        var result = await journal.ReplaceSideAsync(
            ReadSubject(),
            campaignId,
            recordId,
            side,
            WritableObjectReader.ParseArray(body),
            cancellationToken);
        if (result.ScopeLost)
            return NoContent();
        return Ok(ToMetadata(result.Metadata!));
    }

    private Subject? ReadSubject() => SubjectReader.Parse(Request.Headers["X-Subject"]);

    private static JournalRecordResponse ToMetadata(JournalMetadata metadata) =>
        new(
            metadata.Id,
            metadata.AuthorId,
            metadata.Kind,
            metadata.Title,
            metadata.Closed,
            metadata.Deadline is null
                ? null
                : new JournalDateResponse(
                    metadata.Deadline.Year,
                    metadata.Deadline.Month,
                    metadata.Deadline.Day),
            metadata.HistoricalDeadline,
            metadata.Participants.Select(participant => new JournalParticipantResponse(
                participant.Name,
                participant.Side,
                participant.CharacterId,
                participant.Restricted)).ToArray(),
            metadata.CanManage);

    private static JournalRecordResponse ToFull(JournalFullRecord record) =>
        ToMetadata(record.Metadata) with
        {
            Data = new JournalDataResponse(record.Description)
        };

    public sealed record JournalDateResponse(int Year, int Month, int Day);

    public sealed record JournalParticipantResponse(
        string Name,
        string Side,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Guid? CharacterId,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Restricted);

    public sealed record JournalDataResponse(string Description);

    public sealed record JournalRecordResponse(
        Guid Id,
        int? AuthorId,
        string Kind,
        string Title,
        bool Closed,
        JournalDateResponse? Deadline,
        string? HistoricalDeadline,
        IReadOnlyList<JournalParticipantResponse> Participants,
        bool CanManage,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] JournalDataResponse? Data = null);
}
