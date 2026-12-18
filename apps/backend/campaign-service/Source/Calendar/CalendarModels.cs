using System.ComponentModel.DataAnnotations;

namespace Tdn.Campaigns.Calendar;

public sealed record CalendarDate([param: Range(1, int.MaxValue)] int Year, [param: Range(1, int.MaxValue)] int Month, [param: Range(1, int.MaxValue)] int Day);
public sealed record CalendarMonthRule([param: Required] string Name, [param: Range(1, int.MaxValue)] int? OrdinaryDays, [param: Range(1, int.MaxValue)] int? LeapDays);
public sealed record CalendarCycle([param: Range(1, int.MaxValue)] int FirstYear, [param: Range(1, int.MaxValue)] int Interval);
public sealed record CalendarAnchor([param: Required] CalendarDate Date, [param: Range(1, int.MaxValue)] int Weekday);
public sealed record CalendarRules([param: Required] string[] Weekdays, [param: Required] CalendarMonthRule[] Months, CalendarCycle? LeapCycle, [param: Required] CalendarAnchor Anchor);
public sealed record CalendarState(long Revision, CalendarRules Rules, CalendarDate CurrentDate, int CurrentWeekday);
public sealed record CalendarReadDto(CalendarState? Calendar);
public sealed record CalendarMonthRef(int Year, int Month);
public sealed record CalendarMonthView(long Revision, int Year, int Month, string[] Months, int DayCount, int FirstWeekday, CalendarMonthRef? Previous, CalendarMonthRef? Next);
public sealed record CalendarCreateRequest([param: Required] CalendarRules Rules, [param: Required] CalendarDate CurrentDate);
public sealed record CalendarReplaceRequest([param: Range(1, 9007199254740991)] long ExpectedRevision, [param: Required] CalendarRules Rules);
public sealed record CalendarSetDayRequest([param: Range(1, 9007199254740991)] long ExpectedRevision, [param: Required] CalendarDate CurrentDate);
public sealed record CalendarShiftRequest([param: Range(1, 9007199254740991)] long ExpectedRevision, [param: Required] string? Command, [param: Required, Range(int.MinValue, int.MaxValue)] int? Days);

public sealed class CalendarEntity
{
    public int CampaignId { get; set; }
    public long Revision { get; set; }
    public required string RulesJson { get; set; }
    public int CurrentYear { get; set; }
    public int CurrentMonth { get; set; }
    public int CurrentDay { get; set; }
}
