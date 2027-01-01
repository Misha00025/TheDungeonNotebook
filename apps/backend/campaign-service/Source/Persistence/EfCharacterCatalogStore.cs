using Microsoft.EntityFrameworkCore;
using System.Data;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

public sealed class EfCharacterCatalogStore<TCatalog>(CampaignDbContext db) : ICharacterCatalogStore<TCatalog> where TCatalog : ICatalogType
{
    public async Task<IReadOnlyList<CharacterCatalogEntry<TCatalog>>> ListAsync(int campaignId, Guid characterId, CancellationToken ct) => await db.Set<CharacterCatalogEntry<TCatalog>>().AsNoTracking().Where(x => x.CampaignId == campaignId && x.CharacterId == characterId).OrderBy(x => x.Id).ToArrayAsync(ct);
    public async Task<IReadOnlyList<CharacterCatalogEntry<TCatalog>>> ListByCatalogEntryAsync(int campaignId, Guid catalogEntryId, CancellationToken ct) => await db.Set<CharacterCatalogEntry<TCatalog>>().AsNoTracking().Where(x => x.CampaignId == campaignId && x.CatalogEntryId == catalogEntryId).OrderBy(x => x.CharacterId).ThenBy(x => x.Id).ToArrayAsync(ct);
    public Task<CharacterCatalogEntry<TCatalog>?> GetAsync(int campaignId, Guid characterId, Guid entryId, CancellationToken ct) => db.Set<CharacterCatalogEntry<TCatalog>>().AsNoTracking().SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.CharacterId == characterId && x.Id == entryId, ct);

    public async Task<CharacterCatalogEntry<TCatalog>> CreateAsync(CharacterCatalogEntry<TCatalog> entry, CancellationToken ct)
    {
        try { return await EfCatalogRecordOperations.CreateAsync(db, db.Set<CharacterCatalogEntry<TCatalog>>(), entry, ct); }
        catch (DuplicateResourceException) { throw new DuplicateCharacterCatalogException(); }
    }

    public Task<bool> UpdateQuantityAsync(int campaignId, Guid characterId, Guid entryId, decimal? quantity, long expectedRevision, CancellationToken ct) =>
        EfCatalogRecordOperations.UpdateAsync(db.Set<CharacterCatalogEntry<TCatalog>>().Where(x => x.CampaignId == campaignId && x.CharacterId == characterId && x.Id == entryId), x => x.MetadataRevision, expectedRevision,
            setters => setters.SetProperty(x => x.Quantity, quantity).SetProperty(x => x.MetadataRevision, x => x.MetadataRevision + 1), ct);
    public Task<bool> DeleteAsync(int campaignId, Guid characterId, Guid entryId, long expectedRevision, CancellationToken ct) =>
        EfCatalogRecordOperations.DeleteAsync(db.Set<CharacterCatalogEntry<TCatalog>>().Where(x => x.CampaignId == campaignId && x.CharacterId == characterId && x.Id == entryId), x => x.MetadataRevision, expectedRevision, ct);
    public async Task DeleteByCatalogEntryAsync(int campaignId, Guid catalogEntryId, CancellationToken ct)
    {
        await db.Set<CharacterCatalogEntry<TCatalog>>().Where(x => x.CampaignId == campaignId && x.CatalogEntryId == catalogEntryId).ExecuteDeleteAsync(ct);
    }

    public async Task<T> WithDefinitionLockAsync<T>(int campaignId, Guid catalogEntryId, Func<Task<T>> action, CancellationToken ct)
    {
        return await EfCampaignGuard.ExecuteAsync(db, campaignId, RowLockMode.Shared, IsolationLevel.ReadCommitted, async (_, token) =>
        {
            if (!await LockRowAsync(TCatalog.DefinitionsTable, "Id", campaignId, catalogEntryId, token)) throw NotFound(catalogEntryId);
            return await action();
        }, ct, () => NotFound(catalogEntryId));
    }

    public async Task<T> WithCharacterLockAsync<T>(int campaignId, Guid catalogEntryId, Guid characterId, Func<Task<T>> action, CancellationToken ct)
    {
        return await EfCampaignGuard.ExecuteAsync(db, campaignId, RowLockMode.Shared, IsolationLevel.ReadCommitted, async (_, token) =>
        {
            if (!await LockRowAsync(TCatalog.DefinitionsTable, "Id", campaignId, catalogEntryId, token)) throw NotFound(catalogEntryId);
            if (!await LockRowAsync("Character", "Id", campaignId, characterId, token)) throw NotFound(characterId);
            return await action();
        }, ct, () => NotFound(campaignId));
    }

    public async Task<T> WithNewDefinitionCharacterLockAsync<T>(int campaignId, Guid characterId, Func<Task<T>> action, CancellationToken ct)
    {
        return await EfCampaignGuard.ExecuteAsync(db, campaignId, RowLockMode.Shared, IsolationLevel.ReadCommitted, async (_, token) =>
        {
            if (typeof(TCatalog) == typeof(SkillCatalog) && !await EfDefinitionRowLocks.LockTemplateAsync(db, campaignId, false, token)) throw NotFound(campaignId);
            if (!await LockRowAsync("Character", "Id", campaignId, characterId, token)) throw NotFound(characterId);
            return await action();
        }, ct, () => NotFound(campaignId));
    }

    public Task<T> WithSkillDefinitionGuardAsync<T>(
        int campaignId,
        Guid? definitionId,
        Func<Task<T>> action,
        CancellationToken ct) =>
        EfCampaignGuard.ExecuteAsync(db, campaignId, RowLockMode.Shared, IsolationLevel.ReadCommitted, async (_, token) =>
        {
            if (!await EfDefinitionRowLocks.LockTemplateAsync(db, campaignId, false, token)) throw NotFound(campaignId);
            if (definitionId is { } id && !await LockRowAsync(TCatalog.DefinitionsTable, "Id", campaignId, id, token)) throw NotFound(id);
            return await action();
        }, ct, () => NotFound(campaignId));

    public async Task LockFormulasAsync(int campaignId, IReadOnlyCollection<Guid> formulaIds, CancellationToken ct)
    {
        await EfDefinitionRowLocks.LockFormulasAsync(db, campaignId, formulaIds, ct);
    }

    private async Task<bool> LockRowAsync(string table, string idColumn, int campaignId, Guid id, CancellationToken ct)
        => await EfCatalogRecordOperations.LockAsync(db, table, idColumn, campaignId, id, ct);

    private static DomainException NotFound(object id) => new(404, "not_found", "The requested resource was not found.", id);
}
