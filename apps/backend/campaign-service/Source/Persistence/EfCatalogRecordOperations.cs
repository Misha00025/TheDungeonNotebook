using System.Data;
using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.EntityFrameworkCore.Query;
using MySqlConnector;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

internal static class EfCatalogRecordOperations
{
    public static async Task<TEntity> CreateAsync<TEntity>(CampaignDbContext db, DbSet<TEntity> set, TEntity entity, CancellationToken ct)
        where TEntity : class
    {
        set.Add(entity);
        try
        {
            await db.SaveChangesAsync(ct);
            return entity;
        }
        catch (DbUpdateException exception) when (IsDuplicate(exception))
        {
            db.ChangeTracker.Clear();
            throw new DuplicateResourceException();
        }
    }

    public static async Task<bool> UpdateAsync<TEntity>(
        IQueryable<TEntity> query,
        Expression<Func<TEntity, long>> revision,
        long expectedRevision,
        Expression<Func<SetPropertyCalls<TEntity>, SetPropertyCalls<TEntity>>> setters,
        CancellationToken ct) where TEntity : class
    {
        var predicate = Expression.Lambda<Func<TEntity, bool>>(
            Expression.Equal(revision.Body, Expression.Constant(expectedRevision)),
            revision.Parameters);
        return await query.Where(predicate)
            .ExecuteUpdateAsync(setters, ct) == 1;
    }

    public static async Task<bool> DeleteAsync<TEntity>(
        IQueryable<TEntity> query,
        Expression<Func<TEntity, long>> revision,
        long expectedRevision,
        CancellationToken ct) where TEntity : class
    {
        var predicate = Expression.Lambda<Func<TEntity, bool>>(
            Expression.Equal(revision.Body, Expression.Constant(expectedRevision)),
            revision.Parameters);
        return await query.Where(predicate).ExecuteDeleteAsync(ct) == 1;
    }

    internal static async Task<bool> LockAsync(CampaignDbContext db, string table, string idColumn, int campaignId, Guid? id, CancellationToken ct)
    {
        if (table == "Campaign" && id is null)
            return await CampaignRowLock.LockAsync(db.Database.CurrentTransaction!.GetDbTransaction(), campaignId, ct);

        await using var command = db.Database.GetDbConnection().CreateCommand();
        command.Transaction = db.Database.CurrentTransaction!.GetDbTransaction();
        command.CommandText = id is null
            ? $"SELECT 1 FROM `{table}` WHERE `Id` = @campaignId FOR UPDATE"
            : $"SELECT 1 FROM `{table}` WHERE `CampaignId` = @campaignId AND `{idColumn}` = @id FOR UPDATE";
        var campaign = command.CreateParameter();
        campaign.ParameterName = "@campaignId";
        campaign.Value = campaignId;
        command.Parameters.Add(campaign);
        if (id is { } resourceId)
        {
            var value = command.CreateParameter();
            value.ParameterName = "@id";
            value.DbType = DbType.String;
            value.Value = resourceId.ToString("D");
            command.Parameters.Add(value);
        }
        return await command.ExecuteScalarAsync(ct) is not null;
    }

    internal static bool IsDuplicate(Exception exception)
    {
        for (Exception? current = exception; current is not null; current = current.InnerException)
            if (current is MySqlException mysql && mysql.Number == 1062) return true;
        return false;
    }
}
