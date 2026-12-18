using System.Text.Json.Serialization;
using System.Text.Json;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Calendar;

namespace Tdn.Campaigns.Journal;

[JsonConverter(typeof(JournalKindConverter))]
public enum JournalKind { Quest, Promise }
[JsonConverter(typeof(JournalSideConverter))]
public enum JournalSide { First, Second }

public sealed class JournalKindConverter() : JsonStringEnumConverter<JournalKind>(JsonNamingPolicy.CamelCase) { }
public sealed class JournalSideConverter() : JsonStringEnumConverter<JournalSide>(JsonNamingPolicy.CamelCase) { }

public sealed class JournalRecord
{
    public Guid Id { get; set; }
    public int CampaignId { get; set; }
    public int AuthorType { get; set; }
    public int AuthorId { get; set; }
    public JournalKind Kind { get; set; }
    public required string Title { get; set; }
    public required string Description { get; set; }
    public bool Closed { get; set; }
    public long Revision { get; set; } = 1;
    public Guid? StatusId { get; set; }
    public JournalStatus? Status { get; set; }
    public int? DeadlineYear { get; set; }
    public int? DeadlineMonth { get; set; }
    public int? DeadlineDay { get; set; }
    public string? HistoricalDeadline { get; set; }
    public List<JournalParticipant> Participants { get; set; } = [];

    public void ClearStatus()
    {
        StatusId = null;
        Revision++;
    }

    public void SetLiveDeadline(CalendarDate date)
    {
        DeadlineYear = date.Year;
        DeadlineMonth = date.Month;
        DeadlineDay = date.Day;
        HistoricalDeadline = null;
    }

    public void ClearLiveDeadline()
    {
        DeadlineYear = null;
        DeadlineMonth = null;
        DeadlineDay = null;
    }

    public void SetHistoricalDeadline(CalendarDate date, CalendarRules rules)
    {
        var months = CalendarMath.PresentMonths(rules, date.Year);
        HistoricalDeadline = $"{date.Day} {months[date.Month - 1].Rule.Name}, year {date.Year}";
        DeadlineYear = null;
        DeadlineMonth = null;
        DeadlineDay = null;
        Revision++;
    }
}

public sealed class JournalStatus
{
    public Guid Id { get; set; }
    public int CampaignId { get; set; }
    public required string Name { get; set; }
    public long Revision { get; set; } = 1;
}

public sealed class JournalParticipant
{
    public int CampaignId { get; set; }
    public Guid RecordId { get; set; }
    public JournalRecord? Record { get; set; }
    public JournalSide Side { get; set; }
    public int Position { get; set; }
    public Guid? CharacterId { get; set; }
    public CharacterMetadata? Character { get; set; }
    public string? Name { get; set; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record JournalParticipantInput(Guid? CharacterId, string? Name);
public sealed record JournalPartyEntry(JournalSide Side, JournalParticipantInput Participant);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record JournalPartiesInput(JournalParticipantInput[] First, JournalParticipantInput[] Second);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record JournalParticipantChange(string Op, JournalSide Side, int? Index, JournalParticipantInput? Participant);
public sealed record JournalParticipantDto(string Name, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Guid? CharacterId = null);
public sealed record JournalStatusDto(Guid Id, string Name, long Revision);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record StrictJournalDeadline(
    [property: JsonRequired] long CalendarRevision,
    [property: JsonRequired] CalendarDate? Date);
public sealed record JournalLiveDeadlineDto(CalendarDate Date, string MonthName);
public sealed record JournalHistoricalDeadlineDto(string Text);
public sealed record JournalDueEntryDto(Guid Id, int Day, string Title, bool Closed);
public sealed record JournalDueDto(long CalendarRevision, int Year, int Month, IReadOnlyList<JournalDueEntryDto> Entries);
public sealed record JournalDeadlineBlockerDto(Guid Id, string Title, CalendarDate Date);
public sealed record JournalPartiesDto(JournalParticipantDto[] First, JournalParticipantDto[] Second);
public sealed record JournalRecordDto(Guid Id, long Revision, JournalKind Kind, string Title, string Description, JournalPartiesDto Parties, bool Closed, object? Status, object? Deadline, bool CanManage);
public sealed record JournalSummaryDto(Guid Id, long Revision, JournalKind Kind, string Title, JournalPartiesDto Parties, bool Closed, object? Status, object? Deadline, bool CanManage);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record StrictJournalStatusCreateRequest([property: JsonRequired] string? Name);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record StrictJournalStatusUpdateRequest([property: JsonRequired] long ExpectedRevision, [property: JsonRequired] string? Name);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record StrictJournalCreateRequest(
    [property: JsonRequired] JournalKind Kind,
    [property: JsonRequired] string? Title,
    [property: JsonRequired] string? Description,
    [property: JsonRequired] JournalPartiesInput? Parties,
    JsonElement Deadline = default);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record StrictJournalPatchRequest(
    [property: JsonRequired] long ExpectedRevision,
    JsonElement Title,
    JsonElement Description,
    JsonElement ParticipantChanges,
    JsonElement Closed,
    JsonElement StatusId = default,
    JsonElement Deadline = default);
