using System.Data.Common;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Materials;

namespace Tdn.Campaigns.Persistence;

public sealed class EfMaterialStore(CampaignDbContext db) : IMaterialStore
{
    public async Task<MaterialPage> ListAsync(
        MaterialArea area,
        MaterialListFilter filter,
        CancellationToken cancellationToken)
    {
        try
        {
            var query = Select(area, filter.CampaignId, filter.IsAdmin, filter);
            var total = await query.CountAsync(cancellationToken);
            IOrderedQueryable<Material> ordered = filter.Sort switch
            {
                MaterialSort.Id when filter.Range.Direction == ListDirection.Descending =>
                    query.OrderByDescending(material => material.Id),
                MaterialSort.Id => query.OrderBy(material => material.Id),
                MaterialSort.Title when filter.Range.Direction == ListDirection.Descending =>
                    query.OrderByDescending(material => material.Title).ThenBy(material => material.Id),
                MaterialSort.Title => query.OrderBy(material => material.Title).ThenBy(material => material.Id),
                _ => throw new InvalidOperationException("The material sort value is unsupported.")
            };
            IQueryable<Material> page = ordered.Skip(filter.Range.Offset);
            if (filter.Range.Limit is int limit)
                page = page.Take(limit);
            return new MaterialPage(await page.ToArrayAsync(cancellationToken), total);
        }
        catch (Exception exception) when (exception is DbException or DbUpdateException)
        {
            throw new CampaignStoreException(writeOutcomeUnknown: false);
        }
    }

    public async Task<Material?> GetAsync(
        MaterialArea area,
        int campaignId,
        Guid materialId,
        bool isAdmin,
        CancellationToken cancellationToken)
    {
        try
        {
            var query = Select(area, campaignId, isAdmin, filter: null);
            return await query.SingleOrDefaultAsync(material => material.Id == materialId, cancellationToken);
        }
        catch (Exception exception) when (exception is DbException or DbUpdateException)
        {
            throw new CampaignStoreException(writeOutcomeUnknown: false);
        }
    }

    public async Task<IReadOnlyDictionary<string, int>> CountTypeUsageAsync(
        MaterialArea area,
        int campaignId,
        IReadOnlyList<string> removedKeys,
        CancellationToken cancellationToken)
    {
        try
        {
            var rows = await CountTypeUsage(area, campaignId, removedKeys)
                .ToListAsync(cancellationToken);
            return rows.ToDictionary(
                row => row.TypeKey,
                row => checked((int)row.UsageCount),
                StringComparer.Ordinal);
        }
        catch (Exception exception) when (exception is DbException or DbUpdateException)
        {
            throw new CampaignStoreException(writeOutcomeUnknown: false);
        }
    }

    public void Add(Material material) => db.Add(material);

    public void Remove(Material material) => db.Remove(material);

    public async Task<TResult> WithCampaignLockAsync<TResult>(
        int campaignId,
        Func<CancellationToken, Task<TResult>> operation,
        CancellationToken cancellationToken)
    {
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            if (!await CampaignRowLock.LockAsync(
                    transaction.GetDbTransaction(),
                    campaignId,
                    cancellationToken))
                throw NotFound();

            var result = await operation(cancellationToken);
            await db.SaveChangesAsync(cancellationToken);

            try
            {
                await transaction.CommitAsync(cancellationToken);
            }
            catch (Exception)
            {
                throw new CampaignStoreException(writeOutcomeUnknown: true);
            }

            return result;
        }
        catch (Exception exception) when (exception is DbException or DbUpdateException)
        {
            db.ChangeTracker.Clear();
            throw new CampaignStoreException(writeOutcomeUnknown: false);
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }

    private IQueryable<Material> Select(
        MaterialArea area,
        int campaignId,
        bool isAdmin,
        MaterialListFilter? filter) =>
        area switch
        {
            MaterialArea.World => Select<WorldMaterial>(campaignId, isAdmin, filter),
            MaterialArea.System => Select<SystemMaterial>(campaignId, isAdmin, filter),
            _ => throw new ArgumentOutOfRangeException(nameof(area))
        };

    private IQueryable<T> Select<T>(
        int campaignId,
        bool isAdmin,
        MaterialListFilter? filter) where T : Material
    {
        var mappedTableName = db.Model.FindEntityType(typeof(T))!.GetTableName()!;
        var parameters = new List<object> { campaignId };
        var sql = $"SELECT m.* FROM `{mappedTableName}` AS m WHERE m.`CampaignId` = {{0}}";
        if (!isAdmin)
            sql += " AND m.`IsPublic` = TRUE";

        if (filter?.TypeKey is not null)
        {
            var parameter = AddParameter(parameters, filter.TypeKey);
            sql += $" AND CAST(m.`TypeKey` AS BINARY) = CAST({parameter} AS BINARY)";
        }

        if (filter?.Tag is not null)
        {
            var parameter = AddParameter(parameters, filter.Tag);
            sql +=
                " AND EXISTS (SELECT 1 FROM JSON_TABLE(m.`Tags`, '$[*]' " +
                "COLUMNS (`value` LONGTEXT CHARACTER SET utf8mb4 PATH '$')) AS tag_values " +
                $"WHERE CAST(tag_values.`value` AS BINARY) = CAST({parameter} AS BINARY))";
        }

        if (filter?.Search is not null)
        {
            var parameter = AddParameter(parameters, filter.Search);
            var loweredParameter = $"CAST(LOWER(CONVERT({parameter} USING utf8mb4)) AS BINARY)";
            sql +=
                " AND (LOCATE(" + loweredParameter +
                ", CAST(LOWER(CONVERT(m.`Title` USING utf8mb4)) AS BINARY)) > 0" +
                " OR LOCATE(" + loweredParameter +
                ", CAST(LOWER(CONVERT(m.`Description` USING utf8mb4)) AS BINARY)) > 0" +
                " OR EXISTS (SELECT 1 FROM JSON_TABLE(m.`Tags`, '$[*]' " +
                "COLUMNS (`value` LONGTEXT CHARACTER SET utf8mb4 PATH '$')) AS search_tags " +
                "WHERE LOCATE(" + loweredParameter +
                ", CAST(LOWER(CONVERT(search_tags.`value` USING utf8mb4)) AS BINARY)) > 0))";
        }

        IQueryable<T> query = db.Set<T>().FromSqlRaw(sql, parameters.ToArray());
        return filter is not null || db.Database.CurrentTransaction is null
            ? query.AsNoTracking()
            : query;
    }

    private IQueryable<TypeUsageRow> CountTypeUsage(
        MaterialArea area,
        int campaignId,
        IReadOnlyList<string> removedKeys)
    {
        var entityType = area switch
        {
            MaterialArea.World => db.Model.FindEntityType(typeof(WorldMaterial))!,
            MaterialArea.System => db.Model.FindEntityType(typeof(SystemMaterial))!,
            _ => throw new ArgumentOutOfRangeException(nameof(area))
        };
        var tableName = entityType.GetTableName()!;
        var sql =
            $"SELECT MIN(m.TypeKey) AS TypeKey, COUNT(*) AS UsageCount FROM `{tableName}` AS m " +
            "JOIN JSON_TABLE({1}, '$[*]' COLUMNS (pos FOR ORDINALITY, " +
            "type_key LONGTEXT CHARACTER SET utf8mb4 PATH '$')) AS removed " +
            "ON CAST(m.TypeKey AS BINARY) = CAST(removed.type_key AS BINARY) " +
            "WHERE m.CampaignId = {0} GROUP BY removed.pos";
        return db.Database.SqlQueryRaw<TypeUsageRow>(
            sql,
            campaignId,
            JsonSerializer.Serialize(removedKeys));
    }

    private static string AddParameter(List<object> parameters, object value)
    {
        var placeholder = $"{{{parameters.Count}}}";
        parameters.Add(value);
        return placeholder;
    }

    private static ApplicationFailureException NotFound() =>
        new(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");

    private sealed class TypeUsageRow
    {
        public string TypeKey { get; set; } = null!;
        public long UsageCount { get; set; }
    }
}
