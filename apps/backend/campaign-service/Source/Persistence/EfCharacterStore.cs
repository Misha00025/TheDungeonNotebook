using System.Data;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

public sealed class EfCharacterStore(CampaignDbContext db) : ICharacterStore
{
    public async Task<NamedListPage<CharacterMetadata>> ListAsync(
        int campaignId, int? userId, Importance? importance, NamedListFilter filter, CancellationToken ct)
    {
        var query = EfListQuery.Named<CharacterMetadata>(db, campaignId, filter.Search);
        if (userId is int memberId)
            query = query.Where(character => db.CharacterAssignments.Any(assignment =>
                assignment.CampaignId == campaignId &&
                assignment.CharacterId == character.Id &&
                assignment.UserId == memberId));
        if (importance is { } exactImportance)
            query = query.Where(character => character.Importance == exactImportance);
        var result = await EfListQuery.ReadAsync(
            query, filter.Range, filter.SortById, character => character.Name, character => character.Id, ct);
        return new NamedListPage<CharacterMetadata>(result.Items, result.Total);
    }

    public Task<CharacterMetadata?> GetAsync(int campaignId, Guid characterId, CancellationToken ct)
    {
        var query = db.CharacterMetadata.AsQueryable();
        if (db.Database.CurrentTransaction is null)
            query = query.AsNoTracking();
        return query.SingleOrDefaultAsync(character => character.CampaignId == campaignId && character.Id == characterId, ct);
    }

    public async Task<CharacterGrant?> GetAssignmentAsync(int campaignId, Guid characterId, int userId, CancellationToken ct)
    {
        var assignment = await db.CharacterAssignments.AsNoTracking().SingleOrDefaultAsync(
            assignment => assignment.CampaignId == campaignId &&
                          assignment.CharacterId == characterId &&
                          assignment.UserId == userId, ct);
        return assignment is null
            ? null
            : new CharacterGrant(assignment.UserId, assignment.CanWrite);
    }

    public async Task<IReadOnlyList<CharacterGrant>> ListAssignmentsAsync(int campaignId, Guid characterId, CancellationToken ct) =>
        await db.CharacterAssignments.AsNoTracking()
            .Where(assignment => assignment.CampaignId == campaignId && assignment.CharacterId == characterId)
            .OrderBy(assignment => assignment.UserId)
            .Select(assignment => new CharacterGrant(assignment.UserId, assignment.CanWrite))
            .ToArrayAsync(ct);

    public void Add(CharacterMetadata metadata) => db.CharacterMetadata.Add(metadata);

    public Task<TResult> WithCampaignGuardAsync<TResult>(
        int campaignId, Func<CancellationToken, Task<TResult>> operation, CancellationToken ct) =>
        EfCampaignGuard.ExecuteAsync(
            db, campaignId, RowLockMode.Shared, IsolationLevel.ReadCommitted,
            (_, lockCt) => operation(lockCt), ct,
            () => new ApplicationFailureException(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found."));

    public Task<TResult> WithCharacterLockAsync<TResult>(
        int campaignId, Guid characterId, bool lockTemplate, Func<CancellationToken, Task<TResult>> operation, CancellationToken ct) =>
        EfCampaignGuard.WithSheetOwnerAsync(db, campaignId, characterId, "Character", lockTemplate, operation, ct);

    public Task<CharacterAssignmentResult> PutAssignmentAsync(
        int campaignId, Guid characterId, int userId, bool canWrite, Func<CancellationToken, Task> authorize, CancellationToken ct) =>
        WithAssignmentLockAsync(campaignId, characterId, userId, authorize, async lockCt =>
        {
            var assignment = await db.CharacterAssignments.SingleOrDefaultAsync(
                row => row.CampaignId == campaignId && row.CharacterId == characterId && row.UserId == userId, lockCt);
            if (assignment is null)
            {
                assignment = new Tdn.Campaigns.Sheets.CharacterAssignment
                {
                    CampaignId = campaignId, CharacterId = characterId, UserId = userId, CanWrite = canWrite
                };
                db.CharacterAssignments.Add(assignment);
                return new CharacterAssignmentResult(new CharacterGrant(userId, canWrite), true);
            }
            assignment.CanWrite = canWrite;
            return new CharacterAssignmentResult(new CharacterGrant(userId, canWrite), false);
        }, ct);

    public Task DeleteAssignmentAsync(int campaignId, Guid characterId, int userId, Func<CancellationToken, Task> authorize, CancellationToken ct) =>
        WithAssignmentLockAsync(campaignId, characterId, userId, authorize, async lockCt =>
        {
            var affected = await db.CharacterAssignments
                .Where(row => row.CampaignId == campaignId && row.CharacterId == characterId && row.UserId == userId)
                .ExecuteDeleteAsync(lockCt);
            if (affected == 0) throw NotFound();
            return true;
        }, ct);

    public Task<CharacterDeleteResult> DeleteCharacterAsync(
        int campaignId, Guid characterId, Func<CancellationToken, Task> authorize, CancellationToken ct) =>
        WithCharacterLockAsync(campaignId, characterId, false, async lockCt =>
        {
            await authorize(lockCt);
            var character = await GetAsync(campaignId, characterId, lockCt) ?? throw NotFound();
            var itemIds = await db.CharacterItems.AsNoTracking()
                .Where(row => row.CampaignId == campaignId && row.CharacterId == characterId)
                .Select(row => row.Id).ToArrayAsync(lockCt);
            var skillIds = await db.CharacterSkills.AsNoTracking()
                .Where(row => row.CampaignId == campaignId && row.CharacterId == characterId)
                .Select(row => row.Id).ToArrayAsync(lockCt);
            await db.JournalParticipants
                .Where(row => row.CampaignId == campaignId && row.CharacterId == characterId)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(row => row.CharacterId, (Guid?)null)
                    .SetProperty(row => row.Name, character.Name), lockCt);
            await db.CharacterAssignments
                .Where(row => row.CampaignId == campaignId && row.CharacterId == characterId)
                .ExecuteDeleteAsync(lockCt);
            await db.CharacterItems.Where(row => row.CampaignId == campaignId && row.CharacterId == characterId).ExecuteDeleteAsync(lockCt);
            await db.CharacterSkills.Where(row => row.CampaignId == campaignId && row.CharacterId == characterId).ExecuteDeleteAsync(lockCt);
            db.CharacterMetadata.Remove(character);
            return new CharacterDeleteResult(characterId, itemIds, skillIds);
        }, ct);

    private Task<TResult> WithAssignmentLockAsync<TResult>(
        int campaignId,
        Guid characterId,
        int userId,
        Func<CancellationToken, Task> authorize,
        Func<CancellationToken, Task<TResult>> operation,
        CancellationToken ct) =>
        EfCampaignGuard.ExecuteAsync(db, campaignId, RowLockMode.Shared, IsolationLevel.ReadCommitted, async (transaction, lockCt) =>
        {
            await authorize(lockCt);
            if (!await CampaignMemberRowLock.LockAsync(transaction, campaignId, userId, lockCt))
                throw NotFound();
            if (!await EfCatalogRecordOperations.LockAsync(db, "Character", "Id", campaignId, characterId, lockCt))
                throw NotFound();
            return await operation(lockCt);
        }, ct, NotFound);

    private static ApplicationFailureException NotFound() =>
        new(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");
}

internal static class CampaignMemberRowLock
{
    internal static async Task<bool> LockAsync(DbTransaction transaction, int campaignId, int userId, CancellationToken ct)
    {
        await using var command = transaction.Connection!.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = "SELECT 1 FROM `CampaignMember` WHERE `CampaignId` = @campaignId AND `UserId` = @userId FOR UPDATE";
        var campaign = command.CreateParameter();
        campaign.ParameterName = "@campaignId";
        campaign.DbType = DbType.Int32;
        campaign.Value = campaignId;
        command.Parameters.Add(campaign);
        var user = command.CreateParameter();
        user.ParameterName = "@userId";
        user.DbType = DbType.Int32;
        user.Value = userId;
        command.Parameters.Add(user);
        return await command.ExecuteScalarAsync(ct) is not null;
    }
}
