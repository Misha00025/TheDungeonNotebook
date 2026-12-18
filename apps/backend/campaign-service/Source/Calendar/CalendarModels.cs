using System.ComponentModel.DataAnnotations;

namespace Tdn.Campaigns.Calendar;

public sealed record CalendarDate([property: Range(1, int.MaxValue)] int Year, [property: Range(1, int.MaxValue)] int Month, [property: Range(1, int.MaxValue)] int Day);
public sealed record CalendarMonthRule([property: Required] string Name, [property: Range(1, int.MaxValue)] int? OrdinaryDays, [property: Range(1, int.MaxValue)] int? LeapDays);
public sealed record CalendarCycle([property: Range(1, int.MaxValue)] int FirstYear, [property: Range(1, int.MaxValue)] int Interval);
public sealed record CalendarAnchor([property: Required] CalendarDate Date, [property: Range(1, int.MaxValue)] int Weekday);
public sealed record CalendarRules([property: Required] string[] Weekdays, [property: Required] CalendarMonthRule[] Months, CalendarCycle? LeapCycle, [property: Required] CalendarAnchor Anchor);
public sealed record CalendarState(long Revision, CalendarRules Rules, CalendarDate CurrentDate, int CurrentWeekday);
public sealed record CalendarReadDto(CalendarState? Calendar);
public sealed record CalendarMonthRef(int Year, int Month);
public sealed record CalendarMonthView(long Revision, int Year, int Month, string[] Months, int DayCount, int FirstWeekday, CalendarMonthRef? Previous, CalendarMonthRef? Next);
public sealed record CalendarCreateRequest([property: Required] CalendarRules Rules, [property: Required] CalendarDate CurrentDate);
public sealed record CalendarReplaceRequest([property: Range(1, 9007199254740991)] long ExpectedRevision, [property: Required] CalendarRules Rules);
public sealed record CalendarSetDayRequest([property: Range(1, 9007199254740991)] long ExpectedRevision, [property: Required] CalendarDate CurrentDate);
public sealed record CalendarShiftRequest([property: Range(1, 9007199254740991)] long ExpectedRevision, [property: Required] string? Command, [property: Required, Range(int.MinValue, int.MaxValue)] int? Days);

public sealed class CalendarEntity
{
    public int CampaignId { get; set; }
    public long Revision { get; set; }
    public required string RulesJson { get; set; }
    public int CurrentYear { get; set; }
    public int CurrentMonth { get; set; }
    public int CurrentDay { get; set; }
}
