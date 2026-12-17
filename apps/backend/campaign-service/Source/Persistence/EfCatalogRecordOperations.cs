using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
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

    private static bool IsDuplicate(Exception exception)
    {
        for (Exception? current = exception; current is not null; current = current.InnerException)
            if (current is MySqlException mysql && mysql.Number == 1062) return true;
        return false;
    }
}
