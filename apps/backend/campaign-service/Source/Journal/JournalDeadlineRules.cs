using Tdn.Campaigns.Calendar;
using Tdn.Campaigns.Campaigns;

namespace Tdn.Campaigns.Journal;

public static class JournalDeadlineRules
{
    public static JournalDeadlineBlockerDto[] InvalidUnder(IEnumerable<JournalRecord> records, CalendarRules rules) =>
        records.Where(x => x.DeadlineYear is not null)
            .Select(x => new JournalDeadlineBlockerDto(x.Id, x.Title, new CalendarDate(x.DeadlineYear!.Value, x.DeadlineMonth!.Value, x.DeadlineDay!.Value)))
            .Where(x => !IsValid(rules, x.Date))
            .ToArray();

    private static bool IsValid(CalendarRules rules, CalendarDate date)
    {
        try { CalendarMath.ValidateDate(rules, date); return true; }
        catch (DomainException) { return false; }
    }
}
