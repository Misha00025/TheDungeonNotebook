using System.Numerics;

namespace Tdn.Campaigns.Calendars.V1;

public static class CalendarMath
{
    public static void ValidateRules(CalendarRules? rules)
    {
        if (rules is null || rules.Weekdays is null || rules.Weekdays.Length == 0 ||
            rules.Weekdays.Any(string.IsNullOrWhiteSpace) || rules.Months is null ||
            rules.Months.Length == 0 || rules.Months.Any(month => month is null || string.IsNullOrWhiteSpace(month.Name)) ||
            rules.LeapCycle is { FirstYear: < 1 } or { Interval: < 1 })
            throw Error("invalid_calendar_rules", "The calendar rules are invalid.");

        var hasCycle = rules.LeapCycle is not null;
        if (!rules.Months.Any(month => month.OrdinaryDays is > 0) ||
            rules.Months.Any(month =>
                month.OrdinaryDays is <= 0 ||
                month.LeapDays is <= 0 ||
                (month.OrdinaryDays is null && (!hasCycle || month.LeapDays is null)) ||
                (!hasCycle && month.LeapDays is not null)))
            throw Error("invalid_calendar_rules", "The calendar rules are invalid.");
    }

    public static bool IsLeap(CalendarRules rules, int year) =>
        rules.LeapCycle is { } cycle &&
        year >= cycle.FirstYear &&
        ((long)year - cycle.FirstYear) % cycle.Interval == 0;

    public static IReadOnlyList<(CalendarMonthRule Rule, int Days)> PresentMonths(CalendarRules rules, int year)
    {
        var leap = IsLeap(rules, year);
        return rules.Months
            .Where(month => month.OrdinaryDays is not null || leap)
            .Select(month => (month, leap ? month.LeapDays ?? month.OrdinaryDays!.Value : month.OrdinaryDays!.Value))
            .ToArray();
    }

    public static int DayCount(CalendarRules rules, int year, int month)
    {
        var months = PresentMonths(rules, year);
        if (year < 1 || month < 1 || month > months.Count)
            throw Error("invalid_calendar_month", "The requested month is absent in that year.");
        return months[month - 1].Days;
    }

    public static void ValidateDate(CalendarRules rules, GameDate? date, string errorCode = "invalid_calendar_date")
    {
        if (date is null || date.Year < 1 || date.Month < 1 || date.Day < 1)
            throw Error(errorCode, "The date does not exist in these calendar rules.");
        try
        {
            if (date.Day > DayCount(rules, date.Year, date.Month))
                throw Error(errorCode, "The date does not exist in these calendar rules.");
        }
        catch (CalendarDomainException exception) when (exception.Code == "invalid_calendar_month")
        {
            throw Error(errorCode, "The date does not exist in these calendar rules.");
        }
    }

    public static void ValidateAnchor(CalendarRules rules)
    {
        try
        {
            ValidateDate(rules, rules.Anchor?.Date, "invalid_calendar_anchor");
            if (rules.Anchor!.Weekday < 1 || rules.Anchor.Weekday > rules.Weekdays.Length)
                throw Error("invalid_calendar_anchor", "The anchor weekday does not exist.");
        }
        catch (CalendarDomainException exception) when (exception.Code != "invalid_calendar_anchor")
        {
            throw Error("invalid_calendar_anchor", "The anchor date does not exist in these calendar rules.");
        }
    }

    public static BigInteger Ordinal(CalendarRules rules, GameDate date)
    {
        var ordinal = StartOfYear(rules, date.Year);
        var months = PresentMonths(rules, date.Year);
        for (var index = 0; index < date.Month - 1; index++)
            ordinal += months[index].Days;
        return ordinal + date.Day - 1;
    }

    public static GameDate Shift(CalendarRules rules, GameDate date, int days)
    {
        var target = Ordinal(rules, date) + days;
        var finalYear = StartOfYear(rules, int.MaxValue) +
                        PresentMonths(rules, int.MaxValue).Aggregate(BigInteger.Zero, (sum, month) => sum + month.Days) - 1;
        if (target < 0 || target > finalYear)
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
        for (var index = 0; index < months.Count; index++)
        {
            if (remaining < months[index].Days)
                return new(low, index + 1, checked((int)(remaining + 1)));
            remaining -= months[index].Days;
        }
        throw Error("calendar_shift_out_of_range", "The shifted date is outside the representable year range.");
    }

    private static BigInteger StartOfYear(CalendarRules rules, int year)
    {
        var ordinaryYear = rules.Months
            .Where(month => month.OrdinaryDays is not null)
            .Aggregate(BigInteger.Zero, (sum, month) => sum + month.OrdinaryDays!.Value);
        var leapYear = rules.Months.Aggregate(
            BigInteger.Zero,
            (sum, month) => sum + (month.OrdinaryDays is null ? month.LeapDays!.Value : month.LeapDays ?? month.OrdinaryDays.Value));
        var priorYears = (BigInteger)year - 1;
        var leapsBefore = rules.LeapCycle is { } cycle && year > cycle.FirstYear
            ? ((BigInteger)year - 1 - cycle.FirstYear) / cycle.Interval + 1
            : BigInteger.Zero;
        return priorYears * ordinaryYear + leapsBefore * (leapYear - ordinaryYear);
    }

    public static int Weekday(CalendarRules rules, GameDate date)
    {
        var difference = Ordinal(rules, date) - Ordinal(rules, rules.Anchor.Date);
        var modulo = (int)(difference % rules.Weekdays.Length);
        if (modulo < 0) modulo += rules.Weekdays.Length;
        return (int)(((long)rules.Anchor.Weekday - 1 + modulo) % rules.Weekdays.Length) + 1;
    }

    public static CalendarMonthProjection Month(CalendarRules rules, int year, int month)
    {
        if (year < 1)
            throw Error("invalid_calendar_month", "The requested month is absent in that year.");
        var months = PresentMonths(rules, year);
        if (month < 1 || month > months.Count)
            throw Error("invalid_calendar_month", "The requested month is absent in that year.");
        var previous = month > 1
            ? new CalendarMonthReference(year, month - 1)
            : year > 1
                ? new CalendarMonthReference(year - 1, PresentMonths(rules, year - 1).Count)
                : null;
        var next = month < months.Count
            ? new CalendarMonthReference(year, month + 1)
            : year < int.MaxValue
                ? new CalendarMonthReference(year + 1, 1)
                : null;
        return new CalendarMonthProjection(
            year,
            month,
            months.Select(item => item.Rule.Name).ToArray(),
            months[month - 1].Days,
            Weekday(rules, new GameDate(year, month, 1)),
            previous,
            next);
    }

    public static CalendarDomainException Error(string code, string message) => new(code, message);
}
