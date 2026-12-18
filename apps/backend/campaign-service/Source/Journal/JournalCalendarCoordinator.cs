using Tdn.Campaigns.Access;
using Tdn.Campaigns.Calendar;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Journal;

public sealed class JournalCalendarCoordinator(
    CampaignService campaigns,
    CalendarService calendar,
    CampaignCalendarTransaction transaction,
    IJournalDeadlineStore deadlines)
{
    public async Task<CalendarState> ReplaceRulesAsync(Subject? subject, int campaignId, CalendarReplaceRequest request, CancellationToken ct)
    {
        await RequireAdmin(subject, campaignId, ct);
        var (tx, _) = await transaction.BeginAsync(campaignId, ct);
        await using (tx)
        {
            var state = await calendar.ReplaceRulesAsync(subject, campaignId, request, ct);
            var invalid = JournalDeadlineRules.InvalidUnder(await deadlines.LockLiveDeadlinesAsync(campaignId, ct), state.Rules);
            if (invalid.Length > 0) throw new JournalDeadlineConflictException(invalid);
            await CampaignCalendarTransaction.CommitAsync(tx, ct);
            return state;
        }
    }

    public async Task DeleteAsync(Subject? subject, int campaignId, long expectedRevision, CancellationToken ct)
    {
        await RequireAdmin(subject, campaignId, ct);
        var (tx, _) = await transaction.BeginAsync(campaignId, ct);
        await using (tx)
        {
            var oldCalendar = (await calendar.GetAsync(subject, campaignId, ct)).Calendar
                ?? throw new DomainException(404, "calendar_not_found", "The campaign has no configured calendar.");
            await calendar.DeleteAsync(subject, campaignId, expectedRevision, ct);
            var rules = oldCalendar.Rules;
            foreach (var record in await deadlines.LockLiveDeadlinesAsync(campaignId, ct))
                record.SetHistoricalDeadline(
                    new CalendarDate(record.DeadlineYear!.Value, record.DeadlineMonth!.Value, record.DeadlineDay!.Value), rules);
            await deadlines.SaveDeadlineChangesAsync(ct);
            await CampaignCalendarTransaction.CommitAsync(tx, ct);
        }
    }

    private async Task RequireAdmin(Subject? subject, int campaignId, CancellationToken ct)
    {
        if (!(await campaigns.GetAccessAsync(subject, campaignId, ct)).IsAdmin)
            throw new DomainException(403, "forbidden", "The operation is not permitted.");
    }
}
