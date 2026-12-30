namespace Tdn.Campaigns.Calendars.V1;

public sealed record GameDate(int Year, int Month, int Day);

public sealed record CalendarMonthRule(string Name, int? OrdinaryDays, int? LeapDays);

public sealed record CalendarCycle(int FirstYear, int Interval);

public sealed record CalendarAnchor(GameDate Date, int Weekday);

public sealed record CalendarRules(
    string[] Weekdays,
    CalendarMonthRule[] Months,
    CalendarCycle? LeapCycle,
    CalendarAnchor Anchor);

public sealed record CampaignCalendar(CalendarRules Rules, GameDate CurrentDate);

public sealed record CalendarState(CalendarRules Rules, GameDate CurrentDate, int CurrentWeekday);

public sealed record CalendarMonthReference(int Year, int Month);

public sealed record CalendarMonthProjection(
    int Year,
    int Month,
    string[] Months,
    int DayCount,
    int FirstWeekday,
    CalendarMonthReference? Previous,
    CalendarMonthReference? Next);

public sealed class CalendarDomainException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}
