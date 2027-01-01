using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

internal static class EfListQuery
{
    public static IQueryable<TEntity> Named<TEntity>(
        CampaignDbContext db, int campaignId, string? search)
        where TEntity : class
    {
        var entity = db.Model.FindEntityType(typeof(TEntity))
            ?? throw new InvalidOperationException("The named entity is not mapped.");
        var table = entity.GetTableName()
            ?? throw new InvalidOperationException("The named entity has no table.");
        var store = StoreObjectIdentifier.Table(table, entity.GetSchema());
        var campaignColumn = entity.FindProperty("CampaignId")?.GetColumnName(store)
            ?? throw new InvalidOperationException("The named entity has no campaign mapping.");
        var nameColumn = entity.FindProperty(nameof(TemplateMetadata.Name))?.GetColumnName(store)
            ?? throw new InvalidOperationException("The named entity has no name mapping.");
        var sql = $"SELECT m.* FROM `{table}` AS m WHERE m.`{campaignColumn}` = {{0}}";
        var parameters = new List<object> { campaignId };
        if (search is not null)
        {
            var searchParameter = $"{{{parameters.Count}}}";
            parameters.Add(search);
            var columns = new List<string> { $"m.`{nameColumn}`" };
            if (entity.FindProperty("Description")?.GetColumnName(store) is { } descriptionColumn)
                columns.Add($"m.`{descriptionColumn}`");
            sql += " AND (" + string.Join(" OR ", columns.Select(column => LiteralContains(searchParameter, column))) + ")";
        }
        return db.Set<TEntity>().FromSqlRaw(sql, parameters.ToArray()).AsNoTracking();
    }

    public static string LiteralContains(string searchParameter, string columnExpression)
    {
        var lowered = $"CAST(LOWER(CONVERT({searchParameter} USING utf8mb4)) AS BINARY)";
        return $"LOCATE({lowered}, CAST(LOWER(CONVERT({columnExpression} USING utf8mb4)) AS BINARY)) > 0";
    }

    public static async Task<(IReadOnlyList<TEntity> Items, int Total)> ReadAsync<TEntity, TSort, TId>(
        IQueryable<TEntity> filtered,
        ListRange range,
        bool sortById,
        System.Linq.Expressions.Expression<Func<TEntity, TSort>> sort,
        System.Linq.Expressions.Expression<Func<TEntity, TId>> id,
        CancellationToken cancellationToken)
    {
        var total = await filtered.CountAsync(cancellationToken);
        IOrderedQueryable<TEntity> ordered = sortById
            ? range.Direction == ListDirection.Descending ? filtered.OrderByDescending(id) : filtered.OrderBy(id)
            : range.Direction == ListDirection.Descending
                ? filtered.OrderByDescending(sort).ThenBy(id)
                : filtered.OrderBy(sort).ThenBy(id);
        var page = ordered.Skip(range.Offset);
        if (range.Limit is int limit) page = page.Take(limit);
        return (await page.ToArrayAsync(cancellationToken), total);
    }
}
