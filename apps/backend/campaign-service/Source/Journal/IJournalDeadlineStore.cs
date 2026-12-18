using Tdn.Campaigns.Calendar;

namespace Tdn.Campaigns.Journal;

public interface IJournalDeadlineStore
{
    Task<IReadOnlyList<JournalRecord>> LockLiveDeadlinesAsync(int campaignId, CancellationToken ct);
    Task SaveDeadlineChangesAsync(CancellationToken ct);
    Task<(CalendarEntity? Calendar, IReadOnlyList<JournalDueEntryDto> Entries)> ListDueAsync(int campaignId, Guid? characterId, int year, int month, CancellationToken ct);
}
