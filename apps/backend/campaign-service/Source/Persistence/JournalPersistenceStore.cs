using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Journal;

namespace Tdn.Campaigns.Persistence;

public sealed class EfJournalStore(CampaignDbContext db) : IJournalStore, IJournalCharacterReadStore
{
    public async Task<JournalListPage> ListAsync(
        JournalListFilter filter,
        CancellationToken cancellationToken)
    {
        try
        {
            var query = db.JournalRecords.AsNoTracking()
                .Where(record => record.CampaignId == filter.CampaignId);

            if (!filter.IsAdmin)
            {
                if (filter.UserId is not int userId)
                    query = query.Where(_ => false);
                else
                    query = query.Where(record =>
                        db.JournalParticipants.Any(participant =>
                            participant.CampaignId == filter.CampaignId &&
                            participant.RecordId == record.Id &&
                            participant.CharacterId != null &&
                            db.CharacterAssignments.Any(assignment =>
                                assignment.CampaignId == filter.CampaignId &&
                                assignment.CharacterId == participant.CharacterId &&
                                assignment.UserId == userId)));
            }

            if (filter.CharacterId is Guid characterId)
                query = query.Where(record => db.JournalParticipants.Any(participant =>
                    participant.CampaignId == filter.CampaignId &&
                    participant.RecordId == record.Id &&
                    participant.CharacterId == characterId));
            if (filter.Kind is JournalKind kind)
                query = query.Where(record => record.Kind == kind);
            if (filter.Closed is bool closed)
                query = query.Where(record => record.Closed == closed);
            if (!string.IsNullOrEmpty(filter.Search))
            {
                var literal = EscapeLike(filter.Search.ToLowerInvariant());
                query = query.Where(record =>
                    EF.Functions.Like(record.Title.ToLower(), $"%{literal}%", "\\"));
            }
            if (filter.Year is int year)
                query = query.Where(record =>
                    record.DeadlineYear == year &&
                    record.DeadlineMonth == filter.Month);

            var total = await query.CountAsync(cancellationToken);
            IOrderedQueryable<JournalRecord> ordered = filter.Sort switch
            {
                JournalSort.Id when filter.Range.Direction == ListDirection.Descending =>
                    query.OrderByDescending(record => record.Id),
                JournalSort.Id => query.OrderBy(record => record.Id),
                JournalSort.Title when filter.Range.Direction == ListDirection.Descending =>
                    query.OrderByDescending(record => record.Title).ThenBy(record => record.Id),
                _ => query.OrderBy(record => record.Title).ThenBy(record => record.Id)
            };
            IQueryable<JournalRecord> page = ordered.Skip(filter.Range.Offset);
            if (filter.Range.Limit is int limit)
                page = page.Take(limit);
            var records = await page.ToArrayAsync(cancellationToken);
            return new JournalListPage(records, total);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception exception) when (exception is DbException or DbUpdateException)
        {
            throw new JournalStoreException(writeOutcomeUnknown: false);
        }
    }

    public async Task<JournalRecord?> GetAsync(
        int campaignId,
        Guid recordId,
        CancellationToken cancellationToken)
    {
        try
        {
            return await db.JournalRecords.AsNoTracking()
                .SingleOrDefaultAsync(
                    record => record.CampaignId == campaignId && record.Id == recordId,
                    cancellationToken);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception exception) when (exception is DbException or DbUpdateException)
        {
            throw new JournalStoreException(writeOutcomeUnknown: false);
        }
    }

    public async Task<IReadOnlyList<JournalParticipant>> GetParticipantsAsync(
        int campaignId,
        IReadOnlyCollection<Guid> recordIds,
        CancellationToken cancellationToken)
    {
        if (recordIds.Count == 0)
            return [];

        try
        {
            return await db.JournalParticipants.AsNoTracking()
                .Where(participant =>
                    participant.CampaignId == campaignId &&
                    recordIds.Contains(participant.RecordId))
                .OrderBy(participant => participant.RecordId)
                .ThenBy(participant => participant.Side)
                .ThenBy(participant => participant.Position)
                .ToArrayAsync(cancellationToken);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception exception) when (exception is DbException or DbUpdateException)
        {
            throw new JournalStoreException(writeOutcomeUnknown: false);
        }
    }

    public Task<JournalRecordSnapshot> CreateAsync(
        JournalRecord record,
        IReadOnlyList<JournalParticipant> participants,
        CancellationToken cancellationToken) =>
        InTransactionAsync(async ct =>
        {
            db.JournalRecords.Add(record);
            db.JournalParticipants.AddRange(participants);
            await db.SaveChangesAsync(ct);
            return new JournalRecordSnapshot(record, participants);
        }, cancellationToken);

    public Task<JournalRecordSnapshot?> UpdateMetadataAsync(
        int campaignId,
        Guid recordId,
        Func<JournalRecord, IReadOnlyList<JournalParticipant>, CancellationToken, Task> validateAndChange,
        CancellationToken cancellationToken) =>
        InTransactionAsync(async ct =>
        {
            if (!await LockRecordAsync(campaignId, recordId, ct))
                return null;
            var record = await db.JournalRecords.SingleOrDefaultAsync(
                item => item.CampaignId == campaignId && item.Id == recordId,
                ct);
            if (record is null)
                return null;
            var participants = await ReadParticipantsAsync(campaignId, recordId, ct);
            await validateAndChange(record, participants, ct);
            await db.SaveChangesAsync(ct);
            return new JournalRecordSnapshot(record, participants);
        }, cancellationToken);

    public Task<JournalRecordSnapshot?> ReplaceSideAsync(
        int campaignId,
        Guid recordId,
        JournalSide side,
        IReadOnlyList<JournalParticipant> replacements,
        Func<JournalRecord, IReadOnlyList<JournalParticipant>, CancellationToken, Task> validate,
        CancellationToken cancellationToken) =>
        InTransactionAsync(async ct =>
        {
            if (!await LockRecordAsync(campaignId, recordId, ct))
                return null;
            var record = await db.JournalRecords.SingleOrDefaultAsync(
                item => item.CampaignId == campaignId && item.Id == recordId,
                ct);
            if (record is null)
                return null;
            var participants = await ReadParticipantsAsync(campaignId, recordId, ct);
            await validate(record, participants, ct);
            await db.JournalParticipants
                .Where(participant =>
                    participant.CampaignId == campaignId &&
                    participant.RecordId == recordId &&
                    participant.Side == side)
                .ExecuteDeleteAsync(ct);
            db.JournalParticipants.AddRange(replacements);
            await db.SaveChangesAsync(ct);
            var updatedParticipants = await ReadParticipantsAsync(campaignId, recordId, ct);
            return new JournalRecordSnapshot(record, updatedParticipants);
        }, cancellationToken);

    public Task<bool> DeleteAsync(
        int campaignId,
        Guid recordId,
        Func<JournalRecord, IReadOnlyList<JournalParticipant>, CancellationToken, Task> validate,
        CancellationToken cancellationToken) =>
        InTransactionAsync(async ct =>
        {
            if (!await LockRecordAsync(campaignId, recordId, ct))
                return false;
            var record = await db.JournalRecords.SingleOrDefaultAsync(
                item => item.CampaignId == campaignId && item.Id == recordId,
                ct);
            if (record is null)
                return false;
            var participants = await ReadParticipantsAsync(campaignId, recordId, ct);
            await validate(record, participants, ct);
            await db.JournalParticipants
                .Where(participant =>
                    participant.CampaignId == campaignId &&
                    participant.RecordId == recordId)
                .ExecuteDeleteAsync(ct);
            db.JournalRecords.Remove(record);
            await db.SaveChangesAsync(ct);
            return true;
        }, cancellationToken);

    public async Task<IReadOnlyList<JournalCharacterAccess>> ReadAsync(
        int campaignId,
        IReadOnlyCollection<Guid> characterIds,
        int? userId,
        CancellationToken cancellationToken)
    {
        if (characterIds.Count == 0)
            return [];

        try
        {
            var query = db.CharacterMetadata.AsNoTracking()
                .Where(character =>
                    character.CampaignId == campaignId &&
                    characterIds.Contains(character.Id));
            if (userId is not int assignmentUserId)
                return await query
                    .Select(character => new JournalCharacterAccess(
                        character.Id,
                        character.Name,
                        AssignmentCanWrite: null))
                    .ToArrayAsync(cancellationToken);

            return await query
                .Select(character => new JournalCharacterAccess(
                    character.Id,
                    character.Name,
                    db.CharacterAssignments
                        .Where(assignment =>
                            assignment.CampaignId == campaignId &&
                            assignment.CharacterId == character.Id &&
                            assignment.UserId == assignmentUserId)
                        .Select(assignment => (bool?)assignment.CanWrite)
                        .SingleOrDefault()))
                .ToArrayAsync(cancellationToken);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception exception) when (exception is DbException or DbUpdateException)
        {
            throw new JournalStoreException(writeOutcomeUnknown: false);
        }
    }

    private async Task<IReadOnlyList<JournalParticipant>> ReadParticipantsAsync(
        int campaignId,
        Guid recordId,
        CancellationToken cancellationToken) =>
        await db.JournalParticipants.AsNoTracking()
            .Where(participant =>
                participant.CampaignId == campaignId &&
                participant.RecordId == recordId)
            .OrderBy(participant => participant.Side)
            .ThenBy(participant => participant.Position)
            .ToArrayAsync(cancellationToken);

    private async Task<bool> LockRecordAsync(
        int campaignId,
        Guid recordId,
        CancellationToken cancellationToken)
    {
        var transaction = db.Database.CurrentTransaction
            ?? throw new InvalidOperationException("The journal record lock requires an active transaction.");
        await using var command = db.Database.GetDbConnection().CreateCommand();
        command.Transaction = transaction.GetDbTransaction();
        command.CommandText = "SELECT `Id` FROM `JournalRecord` WHERE `CampaignId` = @campaignId AND `Id` = @recordId FOR UPDATE";
        var campaign = command.CreateParameter();
        campaign.ParameterName = "@campaignId";
        campaign.Value = campaignId;
        command.Parameters.Add(campaign);
        var id = command.CreateParameter();
        id.ParameterName = "@recordId";
        id.DbType = System.Data.DbType.String;
        id.Value = recordId.ToString("D");
        command.Parameters.Add(id);
        return await command.ExecuteScalarAsync(cancellationToken) is not null;
    }

    private async Task<T> InTransactionAsync<T>(
        Func<CancellationToken, Task<T>> action,
        CancellationToken cancellationToken)
    {
        IDbContextTransaction transaction;
        try
        {
            transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception exception) when (exception is DbException or DbUpdateException)
        {
            throw new JournalStoreException(writeOutcomeUnknown: false);
        }

        await using (transaction)
        {
            T result;
            try
            {
                result = await action(cancellationToken);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception exception) when (exception is DbException or DbUpdateException)
            {
                throw new JournalStoreException(writeOutcomeUnknown: false);
            }

            try
            {
                await transaction.CommitAsync(cancellationToken);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception exception) when (exception is DbException or DbUpdateException)
            {
                throw new JournalStoreException(writeOutcomeUnknown: true);
            }
            return result;
        }
    }

    private static string EscapeLike(string value) =>
        value.Replace("\\", "\\\\", StringComparison.Ordinal)
            .Replace("%", "\\%", StringComparison.Ordinal)
            .Replace("_", "\\_", StringComparison.Ordinal);
}
