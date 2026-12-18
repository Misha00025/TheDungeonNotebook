using System.Numerics;
using Tdn.Campaigns.Campaigns;

namespace Tdn.Campaigns.Calendar;

public static class CalendarMath
{
    public static void ValidateRules(CalendarRules? rules)
    {
        if (rules is null || rules.Weekdays is null || rules.Weekdays.Length == 0 || rules.Weekdays.Any(string.IsNullOrWhiteSpace)
            || rules.Months is null || rules.Months.Length == 0 || rules.Months.Any(m => m is null || string.IsNullOrWhiteSpace(m.Name))
            || rules.LeapCycle is { FirstYear: < 1 } or { Interval: < 1 })
            throw Error("invalid_calendar_rules", "The calendar rules are invalid.");
        var cycle = rules.LeapCycle is not null;
        if (!rules.Months.Any(m => m.OrdinaryDays is > 0)
            || rules.Months.Any(m => m.OrdinaryDays is <= 0 || m.LeapDays is <= 0
                || (m.OrdinaryDays is null && (!cycle || m.LeapDays is null))
                || (!cycle && m.LeapDays is not null)))
            throw Error("invalid_calendar_rules", "The calendar rules are invalid.");
    }

    public static bool IsLeap(CalendarRules rules, int year) =>
        rules.LeapCycle is { } cycle && year >= cycle.FirstYear && ((long)year - cycle.FirstYear) % cycle.Interval == 0;

    public static IReadOnlyList<(CalendarMonthRule Rule, int Days)> PresentMonths(CalendarRules rules, int year)
    {
        var leap = IsLeap(rules, year);
        return rules.Months.Where(m => m.OrdinaryDays is not null || leap)
            .Select(m => (m, leap ? m.LeapDays ?? m.OrdinaryDays!.Value : m.OrdinaryDays!.Value)).ToArray();
    }

    public static int DayCount(CalendarRules rules, int year, int month)
    {
        var months = PresentMonths(rules, year);
        if (month < 1 || month > months.Count) throw Error("invalid_calendar_month", "The requested month is absent in that year.");
        return months[month - 1].Days;
    }

    public static void ValidateDate(CalendarRules rules, CalendarDate? date, string errorCode = "invalid_calendar_date")
    {
        if (date is null || date.Year < 1 || date.Month < 1 || date.Day < 1)
            throw Error(errorCode, "The date does not exist in these calendar rules.");
        try { if (date.Day > DayCount(rules, date.Year, date.Month)) throw Error(errorCode, "The date does not exist in these calendar rules."); }
        catch (DomainException ex) when (ex.Code == "invalid_calendar_month") { throw Error(errorCode, "The date does not exist in these calendar rules."); }
    }

    public static void ValidateAnchor(CalendarRules rules)
    {
        try
        {
            ValidateDate(rules, rules.Anchor?.Date, "invalid_calendar_anchor");
            if (rules.Anchor!.Weekday < 1 || rules.Anchor.Weekday > rules.Weekdays.Length)
                throw Error("invalid_calendar_anchor", "The anchor weekday does not exist.");
        }
        catch (DomainException ex) when (ex.Code != "invalid_calendar_anchor")
        {
            throw Error("invalid_calendar_anchor", "The anchor date does not exist in these calendar rules.");
        }
    }

    public static BigInteger Ordinal(CalendarRules rules, CalendarDate date)
    {
        var ordinal = StartOfYear(rules, date.Year);
        var months = PresentMonths(rules, date.Year);
        for (var i = 0; i < date.Month - 1; i++) ordinal += months[i].Days;
        return ordinal + date.Day - 1;
    }

    public static CalendarDate Shift(CalendarRules rules, CalendarDate date, int days)
    {
        var target = Ordinal(rules, date) + days;
        var lastYearStart = StartOfYear(rules, int.MaxValue);
        var lastOrdinal = lastYearStart + PresentMonths(rules, int.MaxValue).Aggregate(BigInteger.Zero, (sum, month) => sum + month.Days) - 1;
        if (target < 0 || target > lastOrdinal)
            throw Error("calendar_shift_out_of_range", "The shifted date is outside the representable year range.");

        var low = 1;
        var high = int.MaxValue;
        while (low < high)
        {
            var middle = low + (high - low + 1) / 2;
            if (StartOfYear(rules, middle) <= target) low = middle;
            else high = middle - 1;
        }

        var remaining = target - StartOfYear(rules, low);
        var months = PresentMonths(rules, low);
        for (var i = 0; i < months.Count; i++)
        {
            if (remaining < months[i].Days)
                return new(low, i + 1, checked((int)(remaining + 1)));
            remaining -= months[i].Days;
        }
        throw Error("calendar_shift_out_of_range", "The shifted date is outside the representable year range.");
    }

    private static BigInteger StartOfYear(CalendarRules rules, int year)
    {
        var ordinaryYear = rules.Months.Where(m => m.OrdinaryDays is not null).Aggregate(BigInteger.Zero, (sum, month) => sum + month.OrdinaryDays!.Value);
        var leapYear = rules.Months.Aggregate(BigInteger.Zero,
            (sum, month) => sum + (month.OrdinaryDays is null ? month.LeapDays!.Value : month.LeapDays ?? month.OrdinaryDays.Value));
        var priorYears = (BigInteger)year - 1;
        var leapsBefore = rules.LeapCycle is { } cycle && year > cycle.FirstYear
            ? ((BigInteger)year - 1 - cycle.FirstYear) / cycle.Interval + 1
            : BigInteger.Zero;
        return priorYears * ordinaryYear + leapsBefore * (leapYear - ordinaryYear);
    }

    public static int Weekday(CalendarRules rules, CalendarDate date)
    {
        var difference = Ordinal(rules, date) - Ordinal(rules, rules.Anchor.Date);
        var modulo = (int)(difference % rules.Weekdays.Length);
        if (modulo < 0) modulo += rules.Weekdays.Length;
        return (int)(((long)rules.Anchor.Weekday - 1 + modulo) % rules.Weekdays.Length) + 1;
    }

    public static CalendarMonthView Month(CalendarState state, int year, int month)
    {
        var months = PresentMonths(state.Rules, year);
        if (month < 1 || month > months.Count) throw Error("invalid_calendar_month", "The requested month is absent in that year.");
        CalendarMonthRef? previous = month > 1 ? new(year, month - 1) : year > 1 ? new(year - 1, PresentMonths(state.Rules, year - 1).Count) : null;
        CalendarMonthRef? next = month < months.Count ? new(year, month + 1) : year < int.MaxValue ? new(year + 1, 1) : null;
        return new(state.Revision, year, month, months.Select(m => m.Rule.Name).ToArray(), months[month - 1].Days,
            Weekday(state.Rules, new CalendarDate(year, month, 1)), previous, next);
    }

    public static DomainException Error(string code, string message) => new(400, code, message);
}
