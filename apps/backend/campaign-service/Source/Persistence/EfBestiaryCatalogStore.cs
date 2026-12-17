using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using System.Data;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

public sealed class EfBestiaryCatalogStore<TCatalog>(CampaignDbContext db) : IBestiaryCatalogStore<TCatalog> where TCatalog : ICatalogType
{
    public async Task<IReadOnlyList<BestiaryCatalogChoice<TCatalog>>> ListAsync(int campaignId, Guid creatureId, CancellationToken ct) =>
        await db.Set<BestiaryCatalogChoice<TCatalog>>().AsNoTracking().Where(x => x.CampaignId == campaignId && x.CreatureId == creatureId).OrderBy(x => x.Id).ToArrayAsync(ct);

    public Task<BestiaryCatalogChoice<TCatalog>?> GetAsync(int campaignId, Guid creatureId, Guid id, CancellationToken ct) =>
        db.Set<BestiaryCatalogChoice<TCatalog>>().AsNoTracking().SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.CreatureId == creatureId && x.Id == id, ct);

    public Task<BestiaryCatalogChoice<TCatalog>> CreateAsync(BestiaryCatalogChoice<TCatalog> choice, CancellationToken ct) =>
        EfCatalogRecordOperations.CreateAsync(db, db.Set<BestiaryCatalogChoice<TCatalog>>(), choice, ct);

    public Task<bool> UpdateQuantityAsync(int campaignId, Guid creatureId, Guid id, decimal? quantity, long revision, CancellationToken ct) =>
        EfCatalogRecordOperations.UpdateAsync(db.Set<BestiaryCatalogChoice<TCatalog>>().Where(x => x.CampaignId == campaignId && x.CreatureId == creatureId && x.Id == id), x => x.MetadataRevision, revision,
            setters => setters.SetProperty(x => x.Quantity, quantity).SetProperty(x => x.MetadataRevision, x => x.MetadataRevision + 1), ct);

    public Task<bool> UpdateChanceAsync(int campaignId, Guid creatureId, Guid id, double? chance, long revision, CancellationToken ct) =>
        EfCatalogRecordOperations.UpdateAsync(db.Set<BestiaryCatalogChoice<TCatalog>>().Where(x => x.CampaignId == campaignId && x.CreatureId == creatureId && x.Id == id), x => x.MetadataRevision, revision,
            setters => setters.SetProperty(x => x.Chance, chance).SetProperty(x => x.MetadataRevision, x => x.MetadataRevision + 1), ct);

    public Task<bool> DeleteAsync(int campaignId, Guid creatureId, Guid id, long revision, CancellationToken ct) =>
        EfCatalogRecordOperations.DeleteAsync(db.Set<BestiaryCatalogChoice<TCatalog>>().Where(x => x.CampaignId == campaignId && x.CreatureId == creatureId && x.Id == id), x => x.MetadataRevision, revision, ct);

    public async Task DeleteByDefinitionAsync(int campaignId, Guid definitionId, CancellationToken ct) =>
        await db.Set<BestiaryCatalogChoice<TCatalog>>().Where(x => x.CampaignId == campaignId && x.CatalogEntryId == definitionId).ExecuteDeleteAsync(ct);

    public async Task<TResult> WithLocksAsync<TResult>(int campaignId, Guid definitionId, Guid creatureId, Func<Task<TResult>> action, CancellationToken ct)
        => await WithLocksAsync(campaignId, new[] { definitionId }, creatureId, action, ct);

    public async Task<TResult> WithLocksAsync<TResult>(int campaignId, IReadOnlyCollection<Guid> definitionIds, Guid creatureId, Func<Task<TResult>> action, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        if (!await LockAsync("Campaigns", "Id", campaignId, null, ct))
            throw new DomainException(404, "not_found", "The requested resource was not found.");
        foreach (var id in definitionIds.Where(x => x != Guid.Empty).Distinct().OrderBy(x => x))
            await LockAsync(TCatalog.DefinitionsTable, "Id", campaignId, id, ct);
        if (!await LockAsync("BestiaryCreatures", "Id", campaignId, creatureId, ct))
            throw new DomainException(404, "not_found", "The requested resource was not found.");
        var result = await action();
        await transaction.CommitAsync(ct);
        return result;
    }

    private async Task<bool> LockAsync(string table, string idColumn, int campaignId, Guid? id, CancellationToken ct)
    {
        await using var command = db.Database.GetDbConnection().CreateCommand();
        command.Transaction = db.Database.CurrentTransaction!.GetDbTransaction();
        command.CommandText = id is null
            ? $"SELECT 1 FROM `{table}` WHERE `Id` = @campaignId FOR UPDATE"
            : $"SELECT 1 FROM `{table}` WHERE `CampaignId` = @campaignId AND `{idColumn}` = @id FOR UPDATE";
        var campaign = command.CreateParameter(); campaign.ParameterName = "@campaignId"; campaign.Value = campaignId; command.Parameters.Add(campaign);
        if (id is { } resourceId)
        {
            var value = command.CreateParameter(); value.ParameterName = "@id"; value.DbType = DbType.String; value.Value = resourceId.ToString("D"); command.Parameters.Add(value);
        }
        return await command.ExecuteScalarAsync(ct) is not null;
    }

}
