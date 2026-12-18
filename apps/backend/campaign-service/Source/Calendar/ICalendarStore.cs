namespace Tdn.Campaigns.Calendar;

public interface ICalendarStore
{
    Task<CalendarEntity?> GetAsync(int campaignId, CancellationToken ct);
    Task<(CalendarWriteResult Result, CalendarEntity? Entity)> CreateAsync(int campaignId, CalendarRules rules, CalendarDate date, CancellationToken ct);
    Task<(CalendarWriteResult Result, CalendarEntity? Entity)> ReplaceRulesAsync(int campaignId, long expected, CalendarRules rules, CancellationToken ct);
    Task<(CalendarWriteResult Result, CalendarEntity? Entity)> SetDateAsync(int campaignId, long expected, CalendarDate date, CancellationToken ct);
    Task<CalendarWriteResult> DeleteAsync(int campaignId, long expected, CancellationToken ct);
}

public enum CalendarWriteResult { Success, CampaignMissing, Exists, NotFound, Conflict }
