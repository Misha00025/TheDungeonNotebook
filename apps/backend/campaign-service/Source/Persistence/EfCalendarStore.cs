using System.Data.Common;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Tdn.Campaigns.Calendar;
using Tdn.Campaigns.Campaigns;

namespace Tdn.Campaigns.Persistence;

public sealed class EfCalendarStore(CampaignDbContext db) : ICalendarStore
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public async Task<CalendarEntity?> GetAsync(int campaignId, CancellationToken ct) =>
        await db.Calendars.AsNoTracking().SingleOrDefaultAsync(x => x.CampaignId == campaignId, ct);

    public async Task<(CalendarWriteResult Result, CalendarEntity? Entity)> CreateAsync(int campaignId, CalendarRules rules, CalendarDate date, CancellationToken ct)
    {
        var (tx, owner, counter) = await BeginOrJoinAsync(campaignId, ct);
        await using var owned = owner ? tx : null;
        if (counter is null) return (CalendarWriteResult.CampaignMissing, null);
        if (await db.Calendars.AnyAsync(x => x.CampaignId == campaignId, ct)) return (CalendarWriteResult.Exists, null);
        var entity = new CalendarEntity
        {
            CampaignId = campaignId, Revision = await NextRevisionAsync(campaignId, counter.Value, ct),
            RulesJson = JsonSerializer.Serialize(rules, JsonOptions), CurrentYear = date.Year, CurrentMonth = date.Month, CurrentDay = date.Day
        };
        db.Calendars.Add(entity);
        await db.SaveChangesAsync(ct);
        if (owner) await CampaignCalendarTransaction.CommitAsync(tx, ct);
        return (CalendarWriteResult.Success, entity);
    }

    public Task<(CalendarWriteResult Result, CalendarEntity? Entity)> ReplaceRulesAsync(int campaignId, long expected, CalendarRules rules, CancellationToken ct) =>
        UpdateAsync(campaignId, expected, entity => entity.RulesJson = JsonSerializer.Serialize(rules, JsonOptions), ct);

    public Task<(CalendarWriteResult Result, CalendarEntity? Entity)> SetDateAsync(int campaignId, long expected, CalendarDate date, CancellationToken ct) =>
        UpdateAsync(campaignId, expected, entity => { entity.CurrentYear = date.Year; entity.CurrentMonth = date.Month; entity.CurrentDay = date.Day; }, ct);

    private async Task<(CalendarWriteResult Result, CalendarEntity? Entity)> UpdateAsync(int campaignId, long expected, Action<CalendarEntity> update, CancellationToken ct)
    {
        var (tx, owner, counter) = await BeginOrJoinAsync(campaignId, ct);
        await using var owned = owner ? tx : null;
        if (counter is null) return (CalendarWriteResult.CampaignMissing, null);
        var entity = await db.Calendars.SingleOrDefaultAsync(x => x.CampaignId == campaignId, ct);
        if (entity is null) return (CalendarWriteResult.NotFound, null);
        if (entity.Revision != expected) return (CalendarWriteResult.Conflict, null);
        entity.Revision = await NextRevisionAsync(campaignId, counter.Value, ct);
        update(entity);
        await db.SaveChangesAsync(ct);
        if (owner) await CampaignCalendarTransaction.CommitAsync(tx, ct);
        return (CalendarWriteResult.Success, entity);
    }

    public async Task<CalendarWriteResult> DeleteAsync(int campaignId, long expected, CancellationToken ct)
    {
        var (tx, owner, counter) = await BeginOrJoinAsync(campaignId, ct);
        await using var owned = owner ? tx : null;
        if (counter is null) return CalendarWriteResult.CampaignMissing;
        var entity = await db.Calendars.SingleOrDefaultAsync(x => x.CampaignId == campaignId, ct);
        if (entity is null) return CalendarWriteResult.NotFound;
        if (entity.Revision != expected) return CalendarWriteResult.Conflict;
        db.Calendars.Remove(entity);
        await db.SaveChangesAsync(ct);
        if (owner) await CampaignCalendarTransaction.CommitAsync(tx, ct);
        return CalendarWriteResult.Success;
    }

    private async Task<long> NextRevisionAsync(int campaignId, long counter, CancellationToken ct)
    {
        const long maxSafeInteger = 9007199254740991;
        if (counter >= maxSafeInteger) throw new InvalidOperationException("The calendar revision range is exhausted.");
        var next = counter + 1;
        var changed = await db.Campaigns.Where(x => x.Id == campaignId && x.CalendarRevision == counter)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.CalendarRevision, next), ct);
        if (changed != 1) throw new DbUpdateException("The locked campaign calendar revision could not be advanced.");
        return next;
    }

    private async Task<(IDbContextTransaction Transaction, bool Owner, long? Revision)> BeginOrJoinAsync(int campaignId, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is { } current)
            return (current, false, await CampaignCalendarRowLock.LockAsync(campaignId, current.GetDbTransaction(), ct));
        var transaction = await db.Database.BeginTransactionAsync(ct);
        try
        {
            var revision = await CampaignCalendarRowLock.LockAsync(campaignId, transaction.GetDbTransaction(), ct);
            return (transaction, true, revision);
        }
        catch
        {
            await transaction.DisposeAsync();
            throw;
        }
    }
}
