using System.Data;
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
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var counter = await LockCampaignAsync(campaignId, tx.GetDbTransaction(), ct);
        if (counter is null) return (CalendarWriteResult.CampaignMissing, null);
        if (await db.Calendars.AnyAsync(x => x.CampaignId == campaignId, ct)) return (CalendarWriteResult.Exists, null);
        var entity = new CalendarEntity
        {
            CampaignId = campaignId, Revision = await NextRevisionAsync(campaignId, counter.Value, ct),
            RulesJson = JsonSerializer.Serialize(rules, JsonOptions), CurrentYear = date.Year, CurrentMonth = date.Month, CurrentDay = date.Day
        };
        db.Calendars.Add(entity);
        await db.SaveChangesAsync(ct);
        await CommitAsync(tx, ct);
        return (CalendarWriteResult.Success, entity);
    }

    public Task<(CalendarWriteResult Result, CalendarEntity? Entity)> ReplaceRulesAsync(int campaignId, long expected, CalendarRules rules, CancellationToken ct) =>
        UpdateAsync(campaignId, expected, entity => entity.RulesJson = JsonSerializer.Serialize(rules, JsonOptions), ct);

    public Task<(CalendarWriteResult Result, CalendarEntity? Entity)> SetDateAsync(int campaignId, long expected, CalendarDate date, CancellationToken ct) =>
        UpdateAsync(campaignId, expected, entity => { entity.CurrentYear = date.Year; entity.CurrentMonth = date.Month; entity.CurrentDay = date.Day; }, ct);

    private async Task<(CalendarWriteResult Result, CalendarEntity? Entity)> UpdateAsync(int campaignId, long expected, Action<CalendarEntity> update, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var counter = await LockCampaignAsync(campaignId, tx.GetDbTransaction(), ct);
        if (counter is null) return (CalendarWriteResult.CampaignMissing, null);
        var entity = await db.Calendars.SingleOrDefaultAsync(x => x.CampaignId == campaignId, ct);
        if (entity is null) return (CalendarWriteResult.NotFound, null);
        if (entity.Revision != expected) return (CalendarWriteResult.Conflict, null);
        entity.Revision = await NextRevisionAsync(campaignId, counter.Value, ct);
        update(entity);
        await db.SaveChangesAsync(ct);
        await CommitAsync(tx, ct);
        return (CalendarWriteResult.Success, entity);
    }

    public async Task<CalendarWriteResult> DeleteAsync(int campaignId, long expected, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var counter = await LockCampaignAsync(campaignId, tx.GetDbTransaction(), ct);
        if (counter is null) return CalendarWriteResult.CampaignMissing;
        var entity = await db.Calendars.SingleOrDefaultAsync(x => x.CampaignId == campaignId, ct);
        if (entity is null) return CalendarWriteResult.NotFound;
        if (entity.Revision != expected) return CalendarWriteResult.Conflict;
        db.Calendars.Remove(entity);
        await db.SaveChangesAsync(ct);
        await CommitAsync(tx, ct);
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

    private static async Task<long?> LockCampaignAsync(int campaignId, DbTransaction transaction, CancellationToken ct)
    {
        await using var command = transaction.Connection!.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = "SELECT `CalendarRevision` FROM `Campaigns` WHERE `Id` = @campaignId FOR UPDATE";
        var id = command.CreateParameter();
        id.ParameterName = "@campaignId"; id.DbType = DbType.Int32; id.Value = campaignId; command.Parameters.Add(id);
        var value = await command.ExecuteScalarAsync(ct);
        return value is null or DBNull ? null : Convert.ToInt64(value);
    }

    private static async Task CommitAsync(IDbContextTransaction transaction, CancellationToken ct)
    {
        try { await transaction.CommitAsync(ct); }
        catch (OperationCanceledException) { throw; }
        catch (DbUpdateException) { throw new CampaignStoreException(true); }
        catch (DbException) { throw new CampaignStoreException(true); }
    }
}
