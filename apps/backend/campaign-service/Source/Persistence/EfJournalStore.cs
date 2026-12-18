using System.Data;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Tdn.Campaigns.Calendar;
using Tdn.Campaigns.Journal;

namespace Tdn.Campaigns.Persistence;

public sealed class EfJournalStore(CampaignDbContext db) : IJournalStore, IJournalStatusStore, IJournalStatusAssignmentStore, IJournalDeadlineStore
{
    public async Task<IReadOnlyList<JournalRecord>> ListAsync(int campaignId, Guid? characterId, JournalKind? kind, bool? closed, CancellationToken ct)
    {
        var query = Visible(db.JournalRecords.AsNoTracking().Where(x => x.CampaignId == campaignId), characterId);
        if (kind is not null) query = query.Where(x => x.Kind == kind);
        if (closed is not null) query = query.Where(x => x.Closed == closed);
        return await query.Include(x => x.Status).Include(x => x.Participants).ThenInclude(x => x.Character).OrderByDescending(x => x.Id).ToArrayAsync(ct);
    }

    public Task<JournalRecord?> GetAsync(int campaignId, Guid id, Guid? characterId, CancellationToken ct) =>
        Visible(db.JournalRecords.AsNoTracking().Where(x => x.CampaignId == campaignId && x.Id == id), characterId)
            .Include(x => x.Status).Include(x => x.Participants).ThenInclude(x => x.Character).SingleOrDefaultAsync(ct);

    public async Task<JournalRecord> CreateAsync(JournalRecord record, CancellationToken ct)
    {
        var owner = db.Database.CurrentTransaction is null;
        var tx = db.Database.CurrentTransaction ?? await db.Database.BeginTransactionAsync(ct);
        await using var owned = owner ? tx : null;
        var ids = record.Participants.Where(x => x.CharacterId is not null).Select(x => x.CharacterId!.Value).Distinct().OrderBy(x => x).ToArray();
        await LockCharacters(record.CampaignId, ids, tx, ct);
        foreach (var id in ids)
            if (!await db.CharacterMetadata.AnyAsync(x => x.CampaignId == record.CampaignId && x.Id == id, ct))
                throw new JournalInvalidCharacterException();
        db.JournalRecords.Add(record);
        try
        {
            await db.SaveChangesAsync(ct);
            if (owner) await CampaignCalendarTransaction.CommitAsync(tx, ct);
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception exception) when (exception is DbException or DbUpdateException) { throw new CampaignStoreException(true); }
        return record;
    }

    public Task<JournalWriteResult> UpdateAsync(int campaignId, Guid id, Guid? characterId, IReadOnlyCollection<Guid> targetCharacterIds, long expectedRevision, Func<JournalRecord, Task> validate, Action<JournalRecord> change, CancellationToken ct) =>
        UpdateCoreAsync(campaignId, id, characterId, targetCharacterIds, false, null, expectedRevision, validate, change, ct);

    public Task<JournalWriteResult> UpdateWithStatusAsync(int campaignId, Guid id, Guid? characterId, IReadOnlyCollection<Guid> targetCharacterIds, Guid? statusId, long expectedRevision, Func<JournalRecord, Task> validate, Action<JournalRecord> change, CancellationToken ct) =>
        UpdateCoreAsync(campaignId, id, characterId, targetCharacterIds, true, statusId, expectedRevision, validate, change, ct);

    private async Task<JournalWriteResult> UpdateCoreAsync(int campaignId, Guid id, Guid? characterId, IReadOnlyCollection<Guid> targetCharacterIds, bool setStatus, Guid? statusId, long expectedRevision, Func<JournalRecord, Task> validate, Action<JournalRecord> change, CancellationToken ct)
    {
        var initial = await db.JournalRecords.AsNoTracking().Where(x => x.CampaignId == campaignId && x.Id == id)
            .SelectMany(x => x.Participants).Where(x => x.CharacterId != null).Select(x => x.CharacterId!.Value).Distinct().ToArrayAsync(ct);
        var owner = db.Database.CurrentTransaction is null;
        var tx = db.Database.CurrentTransaction ?? await db.Database.BeginTransactionAsync(ct);
        await using var owned = owner ? tx : null;
        var locks = initial.Concat(targetCharacterIds).Distinct().OrderBy(x => x).ToArray();
        await LockCharacters(campaignId, locks, tx, ct);
        var targetStatusExists = !setStatus || statusId is null || await LockStatus(campaignId, statusId.Value, tx, ct);
        if (!await LockRecord(campaignId, id, tx, ct)) return JournalWriteResult.NotFound;
        var record = await db.JournalRecords.Include(x => x.Status).Include(x => x.Participants).ThenInclude(x => x.Character).SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.Id == id, ct);
        if (record is null || characterId is { } scope && !record.Participants.Any(x => x.CharacterId == scope)) return JournalWriteResult.NotFound;
        if (record.Revision != expectedRevision) return JournalWriteResult.Conflict;
        if (!targetStatusExists) throw new JournalInvalidStatusException();
        foreach (var target in targetCharacterIds.Distinct())
            if (!await db.CharacterMetadata.AnyAsync(x => x.CampaignId == campaignId && x.Id == target, ct))
                throw new JournalInvalidCharacterException();
        var oldCollection = record.Participants;
        var oldParticipants = oldCollection.ToArray();
        await validate(record);
        var currentIds = record.Participants.Where(x => x.CharacterId != null).Select(x => x.CharacterId!.Value).Distinct().ToArray();
        if (currentIds.Except(locks).Any()) return JournalWriteResult.Conflict;
        change(record);
        if (setStatus)
            record.StatusId = statusId;
        var scopeLost = characterId is { } currentScope && !record.Participants.Any(x => x.CharacterId == currentScope);
        if (!ReferenceEquals(record.Participants, oldCollection))
        {
            await db.JournalParticipants.Where(x => x.CampaignId == campaignId && x.RecordId == id).ExecuteDeleteAsync(ct);
            foreach (var participant in oldParticipants) db.Entry(participant).State = EntityState.Detached;
            db.JournalParticipants.AddRange(record.Participants);
        }
        record.Revision++;
        try
        {
            await db.SaveChangesAsync(ct);
            if (owner) await CampaignCalendarTransaction.CommitAsync(tx, ct);
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception exception) when (exception is DbException or DbUpdateException) { throw new CampaignStoreException(true); }
        return scopeLost ? JournalWriteResult.ScopeLost : JournalWriteResult.Updated;
    }

    public async Task<JournalWriteResult> DeleteAsync(int campaignId, Guid id, Guid? characterId, long expectedRevision, CancellationToken ct)
    {
        var ids = await db.JournalRecords.AsNoTracking().Where(x => x.CampaignId == campaignId && x.Id == id)
            .SelectMany(x => x.Participants).Where(x => x.CharacterId != null).Select(x => x.CharacterId!.Value).Distinct().ToArrayAsync(ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockCharacters(campaignId, ids, tx, ct);
        if (!await LockRecord(campaignId, id, tx, ct)) return JournalWriteResult.NotFound;
        var record = await db.JournalRecords.SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.Id == id, ct);
        if (record is null) return JournalWriteResult.NotFound;
        if (characterId is { } scope && !await db.JournalParticipants.AnyAsync(x => x.CampaignId == campaignId && x.RecordId == id && x.CharacterId == scope, ct)) return JournalWriteResult.NotFound;
        if (record.Revision != expectedRevision) return JournalWriteResult.Conflict;
        db.JournalRecords.Remove(record);
        try { await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); }
        catch (OperationCanceledException) { throw; }
        catch (Exception exception) when (exception is DbException or DbUpdateException) { throw new CampaignStoreException(true); }
        return JournalWriteResult.Deleted;
    }

    public async Task<IReadOnlyList<JournalStatus>> ListStatusesAsync(int campaignId, CancellationToken ct) =>
        await db.JournalStatuses.AsNoTracking().Where(x => x.CampaignId == campaignId).OrderBy(x => x.Name).ThenBy(x => x.Id).ToArrayAsync(ct);

    public Task<JournalStatus?> GetStatusAsync(int campaignId, Guid id, CancellationToken ct) =>
        db.JournalStatuses.AsNoTracking().SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.Id == id, ct);

    public async Task<JournalStatus> CreateStatusAsync(JournalStatus status, CancellationToken ct)
    {
        db.JournalStatuses.Add(status);
        try { await db.SaveChangesAsync(ct); return status; }
        catch (OperationCanceledException) { throw; }
        catch (Exception exception) when (exception is DbException or DbUpdateException) { throw new CampaignStoreException(true); }
    }

    public async Task<bool> UpdateStatusAsync(int campaignId, Guid id, string name, long expectedRevision, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (!await LockStatus(campaignId, id, tx, ct)) return false;
        var changed = await db.JournalStatuses.Where(x => x.CampaignId == campaignId && x.Id == id && x.Revision == expectedRevision)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.Name, name).SetProperty(x => x.Revision, x => x.Revision + 1), ct);
        if (changed != 1) return false;
        try { await tx.CommitAsync(ct); }
        catch (OperationCanceledException) { throw; }
        catch (Exception exception) when (exception is DbException or DbUpdateException) { throw new CampaignStoreException(true); }
        return true;
    }

    public async Task<JournalStatusWriteResult> DeleteStatusAsync(int campaignId, Guid id, long expectedRevision, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (!await LockStatus(campaignId, id, tx, ct)) return JournalStatusWriteResult.NotFound;
        var status = await db.JournalStatuses.SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.Id == id, ct);
        if (status is null) return JournalStatusWriteResult.NotFound;
        if (status.Revision != expectedRevision) return JournalStatusWriteResult.Conflict;
        var records = await LockAssignedRecords(campaignId, id, ct);
        foreach (var record in records)
            record.ClearStatus();
        db.JournalStatuses.Remove(status);
        try { await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); }
        catch (OperationCanceledException) { throw; }
        catch (Exception exception) when (exception is DbException or DbUpdateException) { throw new CampaignStoreException(true); }
        return JournalStatusWriteResult.Deleted;
    }

    public async Task<IReadOnlyList<JournalRecord>> LockLiveDeadlinesAsync(int campaignId, CancellationToken ct) =>
        await db.JournalRecords.FromSqlInterpolated(
            $"SELECT * FROM `JournalRecords` WHERE `CampaignId` = {campaignId} AND `DeadlineYear` IS NOT NULL ORDER BY `Id` FOR UPDATE")
            .ToArrayAsync(ct);

    public Task SaveDeadlineChangesAsync(CancellationToken ct) => db.SaveChangesAsync(ct);

    public async Task<(CalendarEntity? Calendar, IReadOnlyList<JournalDueEntryDto> Entries)> ListDueAsync(int campaignId, Guid? characterId, int year, int month, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var calendar = await db.Calendars.AsNoTracking().SingleOrDefaultAsync(x => x.CampaignId == campaignId, ct);
        if (calendar is null) return (null, []);
        var query = Visible(db.JournalRecords.AsNoTracking().Where(x =>
            x.CampaignId == campaignId && x.DeadlineYear == year && x.DeadlineMonth == month), characterId);
        var entries = await query.OrderBy(x => x.DeadlineDay).ThenBy(x => x.Id)
            .Select(x => new JournalDueEntryDto(x.Id, x.DeadlineDay!.Value, x.Title, x.Closed)).ToArrayAsync(ct);
        return (calendar, entries);
    }

    private static IQueryable<JournalRecord> Visible(IQueryable<JournalRecord> query, Guid? characterId) =>
        characterId is null ? query : query.Where(x => x.Participants.Any(p => p.CharacterId == characterId));

    private async Task LockCharacters(int campaignId, IEnumerable<Guid> ids, IDbContextTransaction tx, CancellationToken ct)
    {
        foreach (var id in ids.Distinct().OrderBy(x => x))
        {
            await using var cmd = db.Database.GetDbConnection().CreateCommand();
            cmd.Transaction = tx.GetDbTransaction();
            cmd.CommandText = "SELECT `Id` FROM `CharacterMetadata` WHERE `CampaignId` = @campaignId AND `Id` = @id FOR UPDATE";
            var campaign = cmd.CreateParameter(); campaign.ParameterName = "@campaignId"; campaign.Value = campaignId; cmd.Parameters.Add(campaign);
            var character = cmd.CreateParameter(); character.ParameterName = "@id"; character.DbType = DbType.String; character.Value = id.ToString("D"); cmd.Parameters.Add(character);
            await cmd.ExecuteScalarAsync(ct);
        }
    }

    private async Task<bool> LockRecord(int campaignId, Guid recordId, IDbContextTransaction tx, CancellationToken ct)
    {
        await using var cmd = db.Database.GetDbConnection().CreateCommand();
        cmd.Transaction = tx.GetDbTransaction();
        cmd.CommandText = "SELECT `Id` FROM `JournalRecords` WHERE `CampaignId` = @campaignId AND `Id` = @id FOR UPDATE";
        var campaign = cmd.CreateParameter(); campaign.ParameterName = "@campaignId"; campaign.Value = campaignId; cmd.Parameters.Add(campaign);
        var record = cmd.CreateParameter(); record.ParameterName = "@id"; record.DbType = DbType.String; record.Value = recordId.ToString("D"); cmd.Parameters.Add(record);
        return await cmd.ExecuteScalarAsync(ct) is not null;
    }

    private async Task<bool> LockStatus(int campaignId, Guid statusId, IDbContextTransaction tx, CancellationToken ct)
    {
        await using var cmd = db.Database.GetDbConnection().CreateCommand();
        cmd.Transaction = tx.GetDbTransaction();
        cmd.CommandText = "SELECT `Id` FROM `JournalStatuses` WHERE `CampaignId` = @campaignId AND `Id` = @id FOR UPDATE";
        var campaign = cmd.CreateParameter(); campaign.ParameterName = "@campaignId"; campaign.Value = campaignId; cmd.Parameters.Add(campaign);
        var status = cmd.CreateParameter(); status.ParameterName = "@id"; status.DbType = DbType.String; status.Value = statusId.ToString("D"); cmd.Parameters.Add(status);
        return await cmd.ExecuteScalarAsync(ct) is not null;
    }

    private Task<JournalRecord[]> LockAssignedRecords(int campaignId, Guid statusId, CancellationToken ct)
    {
        var statusKey = statusId.ToString("D");
        return db.JournalRecords.FromSqlInterpolated(
            $"SELECT * FROM `JournalRecords` WHERE `CampaignId` = {campaignId} AND `StatusId` = {statusKey} ORDER BY `Id` FOR UPDATE")
            .ToArrayAsync(ct);
    }
}
