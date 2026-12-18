using Microsoft.EntityFrameworkCore;
using MySqlConnector;
using System.Data;
using Microsoft.EntityFrameworkCore.Storage;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Sheets;
using System.Linq.Expressions;

namespace Tdn.Campaigns.Persistence;

public sealed class EfResourceStore(CampaignDbContext db) : IResourceStore, IBestiaryResourceStore
{
    public Task<IReadOnlyList<BestiaryCreature>> ListCreaturesAsync(int campaignId, CancellationToken ct) =>
        ListMetadataAsync(db.BestiaryCreatures.Where(x => x.CampaignId == campaignId).OrderBy(x => x.Name), ct);

    public Task<BestiaryCreature?> GetCreatureAsync(int campaignId, Guid id, CancellationToken ct) =>
        GetMetadataAsync(db.BestiaryCreatures.Where(x => x.CampaignId == campaignId && x.Id == id), ct);

    public Task<BestiaryCreature> CreateCreatureAsync(BestiaryCreature creature, CancellationToken ct) =>
        CreateMetadataAsync(db.BestiaryCreatures, creature, ct);

    public async Task<bool> RenameCreatureAsync(int campaignId, Guid id, string name, long expectedRevision, CancellationToken ct) =>
        await AtRevision(db.BestiaryCreatures.Where(x => x.CampaignId == campaignId && x.Id == id), x => x.MetadataRevision, expectedRevision)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.Name, name).SetProperty(x => x.MetadataRevision, x => x.MetadataRevision + 1), ct) == 1;

    public async Task<bool> DeleteCreatureAsync(int campaignId, Guid id, long expectedRevision, Func<Task> cleanup, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await using var command = db.Database.GetDbConnection().CreateCommand();
        command.Transaction = transaction.GetDbTransaction();
        command.CommandText = "SELECT `MetadataRevision` FROM `BestiaryCreatures` WHERE `CampaignId` = @campaignId AND `Id` = @id FOR UPDATE";
        var campaign = command.CreateParameter(); campaign.ParameterName = "@campaignId"; campaign.Value = campaignId; command.Parameters.Add(campaign);
        var resource = command.CreateParameter(); resource.ParameterName = "@id"; resource.DbType = DbType.String; resource.Value = id.ToString("D"); command.Parameters.Add(resource);
        var revision = await command.ExecuteScalarAsync(ct);
        if (revision is null || Convert.ToInt64(revision) != expectedRevision) return false;
        await cleanup();
        await db.BestiaryItems.Where(x => x.CampaignId == campaignId && x.CreatureId == id).ExecuteDeleteAsync(ct);
        await db.BestiarySkills.Where(x => x.CampaignId == campaignId && x.CreatureId == id).ExecuteDeleteAsync(ct);
        var deleted = await db.BestiaryCreatures.Where(x => x.CampaignId == campaignId && x.Id == id && x.MetadataRevision == expectedRevision).ExecuteDeleteAsync(ct) == 1;
        if (deleted) await transaction.CommitAsync(ct);
        return deleted;
    }
    public Task<TemplateMetadata?> GetTemplateAsync(int campaignId, CancellationToken cancellationToken) =>
        db.TemplateMetadata.AsNoTracking().SingleOrDefaultAsync(x => x.CampaignId == campaignId, cancellationToken);

    public async Task<bool> RenameTemplateAsync(int campaignId, string name, long expectedRevision, CancellationToken cancellationToken) =>
        await db.TemplateMetadata.Where(x => x.CampaignId == campaignId && x.MetadataRevision == expectedRevision)
            .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Name, name).SetProperty(x => x.MetadataRevision, x => x.MetadataRevision + 1), cancellationToken) == 1;

    public Task<IReadOnlyList<CharacterMetadata>> ListCharactersAsync(int campaignId, CancellationToken cancellationToken) =>
        ListMetadataAsync(db.CharacterMetadata.Where(x => x.CampaignId == campaignId).OrderBy(x => x.Name), cancellationToken);

    public Task<CharacterMetadata?> GetCharacterAsync(int campaignId, Guid characterId, CancellationToken cancellationToken) =>
        GetMetadataAsync(db.CharacterMetadata.Where(x => x.CampaignId == campaignId && x.Id == characterId), cancellationToken);

    public async Task<IReadOnlyList<CharacterMetadata>> ListCharactersForUserAsync(int campaignId, int userId, CancellationToken cancellationToken) =>
        await (from character in db.CharacterMetadata.AsNoTracking()
               join assignment in db.CharacterAssignments.AsNoTracking() on new { character.CampaignId, CharacterId = character.Id } equals new { assignment.CampaignId, assignment.CharacterId }
               where character.CampaignId == campaignId && assignment.UserId == userId
               orderby character.Name
               select character).ToArrayAsync(cancellationToken);

    public Task<CharacterMetadata> CreateCharacterAsync(CharacterMetadata character, CancellationToken cancellationToken) =>
        CreateMetadataAsync(db.CharacterMetadata, character, cancellationToken);

    private async Task<TMetadata> CreateMetadataAsync<TMetadata>(DbSet<TMetadata> set, TMetadata metadata, CancellationToken cancellationToken)
        where TMetadata : class
    {
        set.Add(metadata);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return metadata;
        }
        catch (DbUpdateException exception) when (IsMySqlDuplicate(exception))
        {
            db.ChangeTracker.Clear();
            throw new DuplicateResourceException();
        }
    }

    public async Task<bool> UpdateCharacterAsync(int campaignId, Guid characterId, string name, Importance importance, long expectedRevision, CancellationToken cancellationToken) =>
        await AtRevision(db.CharacterMetadata.Where(x => x.CampaignId == campaignId && x.Id == characterId), x => x.MetadataRevision, expectedRevision)
            .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Name, name).SetProperty(x => x.Importance, importance).SetProperty(x => x.MetadataRevision, x => x.MetadataRevision + 1), cancellationToken) == 1;

    public async Task<bool> DeleteCharacterAsync(int campaignId, Guid characterId, long expectedRevision, Func<Task> cleanup, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await using (var command = db.Database.GetDbConnection().CreateCommand())
        {
            command.Transaction = transaction.GetDbTransaction();
            command.CommandText = "SELECT `MetadataRevision`, `Name` FROM `CharacterMetadata` WHERE `CampaignId` = @campaignId AND `Id` = @id FOR UPDATE";
            var campaign = command.CreateParameter(); campaign.ParameterName = "@campaignId"; campaign.Value = campaignId; command.Parameters.Add(campaign);
            var id = command.CreateParameter(); id.ParameterName = "@id"; id.DbType = DbType.String; id.Value = characterId.ToString("D"); command.Parameters.Add(id);
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            if (!await reader.ReadAsync(cancellationToken)) return false;
            if (Convert.ToInt64(reader.GetValue(0)) != expectedRevision) return false;
            var lastName = reader.GetString(1);
            await reader.DisposeAsync();
            var recordIds = await db.JournalParticipants.Where(x => x.CampaignId == campaignId && x.CharacterId == characterId)
                .Select(x => x.RecordId).Distinct().OrderBy(x => x).ToArrayAsync(cancellationToken);
            if (recordIds.Length > 0)
            {
                await db.JournalParticipants.Where(x => x.CampaignId == campaignId && x.CharacterId == characterId)
                    .ExecuteUpdateAsync(s => s.SetProperty(x => x.CharacterId, (Guid?)null).SetProperty(x => x.Name, lastName), cancellationToken);
                foreach (var recordId in recordIds)
                    await db.JournalRecords.Where(x => x.CampaignId == campaignId && x.Id == recordId)
                        .ExecuteUpdateAsync(s => s.SetProperty(x => x.Revision, x => x.Revision + 1), cancellationToken);
            }
        }

        await cleanup();
        await db.CharacterAssignments.Where(x => x.CampaignId == campaignId && x.CharacterId == characterId).ExecuteDeleteAsync(cancellationToken);
        await db.CharacterItems.Where(x => x.CampaignId == campaignId && x.CharacterId == characterId).ExecuteDeleteAsync(cancellationToken);
        await db.CharacterSkills.Where(x => x.CampaignId == campaignId && x.CharacterId == characterId).ExecuteDeleteAsync(cancellationToken);
        var deleted = await db.CharacterMetadata.Where(x => x.CampaignId == campaignId && x.Id == characterId && x.MetadataRevision == expectedRevision).ExecuteDeleteAsync(cancellationToken) == 1;
        if (deleted) await transaction.CommitAsync(cancellationToken);
        return deleted;
    }

    public async Task<IReadOnlyList<CharacterAssignment>> ListAssignmentsAsync(int campaignId, Guid characterId, CancellationToken cancellationToken) =>
        await db.CharacterAssignments.AsNoTracking().Where(x => x.CampaignId == campaignId && x.CharacterId == characterId).OrderBy(x => x.UserId).ToArrayAsync(cancellationToken);

    public Task<CharacterAssignment?> GetAssignmentAsync(int campaignId, Guid characterId, int userId, CancellationToken cancellationToken) =>
        db.CharacterAssignments.AsNoTracking().SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.CharacterId == characterId && x.UserId == userId, cancellationToken);

    public Task<bool> IsCampaignMemberAsync(int campaignId, int userId, CancellationToken cancellationToken) =>
        db.CampaignMembers.AsNoTracking().AnyAsync(x => x.CampaignId == campaignId && x.UserId == userId, cancellationToken);

    public async Task<MemberUpdateResult> UpsertAssignmentAsync(int campaignId, Guid characterId, int userId, bool canWrite, long expectedRevision, CancellationToken cancellationToken)
    {
        if (expectedRevision == 0)
        {
            db.CharacterAssignments.Add(new CharacterAssignment { CampaignId = campaignId, CharacterId = characterId, UserId = userId, CanWrite = canWrite, MetadataRevision = 1 });
            try
            {
                await db.SaveChangesAsync(cancellationToken);
                return new MemberUpdateResult(1, true);
            }
            catch (DbUpdateException exception) when (IsMySqlDuplicate(exception))
            {
                db.ChangeTracker.Clear();
                return new MemberUpdateResult(null, true);
            }
        }

        var affected = await db.CharacterAssignments.Where(x => x.CampaignId == campaignId && x.CharacterId == characterId && x.UserId == userId && x.MetadataRevision == expectedRevision)
            .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.CanWrite, canWrite).SetProperty(x => x.MetadataRevision, x => x.MetadataRevision + 1), cancellationToken);
        if (affected == 1)
            return new MemberUpdateResult(expectedRevision + 1, true);
        var exists = await db.CharacterAssignments.AnyAsync(x => x.CampaignId == campaignId && x.CharacterId == characterId && x.UserId == userId, cancellationToken);
        return new MemberUpdateResult(null, exists);
    }

    public async Task<bool> DeleteAssignmentAsync(int campaignId, Guid characterId, int userId, long expectedRevision, CancellationToken cancellationToken) =>
        await db.CharacterAssignments.Where(x => x.CampaignId == campaignId && x.CharacterId == characterId && x.UserId == userId && x.MetadataRevision == expectedRevision)
            .ExecuteDeleteAsync(cancellationToken) == 1;

    public async Task<IReadOnlyList<FormulaMetadata>> ListFormulasAsync(int campaignId, CancellationToken cancellationToken) =>
        await db.FormulaMetadata.AsNoTracking().Where(x => x.CampaignId == campaignId).OrderBy(x => x.Name).ToArrayAsync(cancellationToken);

    public Task<FormulaMetadata?> GetFormulaAsync(int campaignId, Guid formulaId, CancellationToken cancellationToken) =>
        db.FormulaMetadata.AsNoTracking().SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.Id == formulaId, cancellationToken);

    public async Task<FormulaMetadata> CreateFormulaAsync(FormulaMetadata formula, CancellationToken cancellationToken)
    {
        db.FormulaMetadata.Add(formula);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return formula;
        }
        catch (DbUpdateException exception) when (IsMySqlDuplicate(exception))
        {
            db.ChangeTracker.Clear();
            throw new DuplicateResourceException();
        }
    }

    public async Task<bool> RenameFormulaAsync(int campaignId, Guid formulaId, string name, long expectedRevision, CancellationToken cancellationToken) =>
        await db.FormulaMetadata.Where(x => x.CampaignId == campaignId && x.Id == formulaId && x.MetadataRevision == expectedRevision)
            .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Name, name).SetProperty(x => x.MetadataRevision, x => x.MetadataRevision + 1), cancellationToken) == 1;

    public async Task<bool> DeleteFormulaAsync(int campaignId, Guid formulaId, long expectedRevision, CancellationToken cancellationToken) =>
        await db.FormulaMetadata.Where(x => x.CampaignId == campaignId && x.Id == formulaId && x.MetadataRevision == expectedRevision)
            .ExecuteDeleteAsync(cancellationToken) == 1;

    public async Task<T> WithFormulaLocksAsync<T>(int campaignId, IReadOnlyCollection<Guid> formulaIds, Func<Task<T>> action, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        foreach (var formulaId in formulaIds.Where(x => x != Guid.Empty).Distinct().OrderBy(x => x))
        {
            await using var command = db.Database.GetDbConnection().CreateCommand();
            command.Transaction = transaction.GetDbTransaction();
            command.CommandText = "SELECT 1 FROM `FormulaMetadata` WHERE `CampaignId` = @campaignId AND `Id` = @id FOR UPDATE";
            var campaign = command.CreateParameter(); campaign.ParameterName = "@campaignId"; campaign.Value = campaignId; command.Parameters.Add(campaign);
            var id = command.CreateParameter(); id.DbType = DbType.String; id.ParameterName = "@id"; id.Value = formulaId.ToString("D"); command.Parameters.Add(id);
            await command.ExecuteScalarAsync(cancellationToken);
        }
        var result = await action();
        await transaction.CommitAsync(cancellationToken);
        return result;
    }

    public async Task<IReadOnlyList<ViewMetadata>> ListViewsAsync(int campaignId, CancellationToken cancellationToken) =>
        await db.ViewMetadata.AsNoTracking().Where(x => x.CampaignId == campaignId).OrderBy(x => x.Name).ToArrayAsync(cancellationToken);

    public Task<ViewMetadata?> GetViewAsync(int campaignId, Guid viewId, CancellationToken cancellationToken) =>
        db.ViewMetadata.AsNoTracking().SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.Id == viewId, cancellationToken);

    public async Task<ViewMetadata> CreateViewAsync(ViewMetadata view, CancellationToken cancellationToken)
    {
        db.ViewMetadata.Add(view);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return view;
        }
        catch (DbUpdateException exception) when (IsMySqlDuplicate(exception))
        {
            db.ChangeTracker.Clear();
            throw new DuplicateResourceException();
        }
    }

    public async Task<bool> RenameViewAsync(int campaignId, Guid viewId, string name, long expectedRevision, CancellationToken cancellationToken) =>
        await db.ViewMetadata.Where(x => x.CampaignId == campaignId && x.Id == viewId && x.MetadataRevision == expectedRevision)
            .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Name, name).SetProperty(x => x.MetadataRevision, x => x.MetadataRevision + 1), cancellationToken) == 1;

    public async Task<bool> DeleteViewAsync(int campaignId, Guid viewId, long expectedRevision, CancellationToken cancellationToken) =>
        await db.ViewMetadata.Where(x => x.CampaignId == campaignId && x.Id == viewId && x.MetadataRevision == expectedRevision)
            .ExecuteDeleteAsync(cancellationToken) == 1;

    private static bool IsMySqlDuplicate(Exception exception)
    {
        for (Exception? current = exception; current is not null; current = current.InnerException)
        {
            if (current is MySqlException mysql && mysql.Number == 1062)
                return true;
        }
        return false;
    }

    private static IQueryable<TEntity> AtRevision<TEntity>(IQueryable<TEntity> query, Expression<Func<TEntity, long>> revision, long expectedRevision)
    {
        var predicate = Expression.Lambda<Func<TEntity, bool>>(
            Expression.Equal(revision.Body, Expression.Constant(expectedRevision)),
            revision.Parameters);
        return query.Where(predicate);
    }

    private static async Task<IReadOnlyList<TEntity>> ListMetadataAsync<TEntity>(IQueryable<TEntity> query, CancellationToken ct) where TEntity : class =>
        await query.AsNoTracking().ToArrayAsync(ct);

    private static Task<TEntity?> GetMetadataAsync<TEntity>(IQueryable<TEntity> query, CancellationToken ct) where TEntity : class =>
        query.AsNoTracking().SingleOrDefaultAsync(ct);
}
