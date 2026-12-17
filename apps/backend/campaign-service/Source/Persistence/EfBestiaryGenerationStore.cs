using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

public sealed class EfBestiaryGenerationStore(CampaignDbContext db) : IBestiaryGenerationStore
{
    public async Task<CharacterMetadataDto> ExecuteAsync(
        int campaignId,
        Guid creatureId,
        Func<IBestiaryGenerationSession, Task<CharacterMetadataDto>> action,
        CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        if (!await EfCatalogRecordOperations.LockAsync(db, "Campaigns", "Id", campaignId, null, ct) ||
            !await EfCatalogRecordOperations.LockAsync(db, "BestiaryCreatures", "Id", campaignId, creatureId, ct))
            throw new DomainException(404, "not_found", "The requested resource was not found.", creatureId);
        return await action(new Session(db, campaignId, creatureId, transaction));
    }

    private sealed class Session(CampaignDbContext db, int campaignId, Guid creatureId, IDbContextTransaction transaction) : IBestiaryGenerationSession
    {
        public async Task<BestiaryGenerationSource> ReadSourceAsync(CancellationToken ct)
        {
            var creature = await db.BestiaryCreatures.AsNoTracking().SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.Id == creatureId, ct)
                ?? throw new DomainException(404, "not_found", "The requested resource was not found.", creatureId);
            var items = await db.BestiaryItems.AsNoTracking().Where(x => x.CampaignId == campaignId && x.CreatureId == creatureId).OrderBy(x => x.Id).ToArrayAsync(ct);
            var skills = await db.BestiarySkills.AsNoTracking().Where(x => x.CampaignId == campaignId && x.CreatureId == creatureId).OrderBy(x => x.Id).ToArrayAsync(ct);
            return new BestiaryGenerationSource(creature, items, skills);
        }

        public async Task LockDefinitionsAsync(IReadOnlyCollection<Guid> itemIds, IReadOnlyCollection<Guid> skillIds, CancellationToken ct)
        {
            foreach (var id in itemIds.Where(x => x != Guid.Empty).Distinct().OrderBy(x => x))
                await EfCatalogRecordOperations.LockAsync(db, ItemCatalog.DefinitionsTable, "Id", campaignId, id, ct);
            foreach (var id in skillIds.Where(x => x != Guid.Empty).Distinct().OrderBy(x => x))
                await EfCatalogRecordOperations.LockAsync(db, SkillCatalog.DefinitionsTable, "Id", campaignId, id, ct);
        }

        public async Task<CharacterMetadata> PublishAsync(
            CharacterMetadata metadata,
            IReadOnlyList<CharacterCatalogEntry<ItemCatalog>> items,
            IReadOnlyList<CharacterCatalogEntry<SkillCatalog>> skills,
            Func<CancellationToken, Task> ensureLeaseAsync,
            CancellationToken ct)
        {
            db.CharacterMetadata.Add(metadata);
            db.CharacterItems.AddRange(items);
            db.CharacterSkills.AddRange(skills);
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException exception) when (EfCatalogRecordOperations.IsDuplicate(exception))
            {
                db.ChangeTracker.Clear();
                throw new DuplicateResourceException();
            }
            await ensureLeaseAsync(ct);
            await transaction.CommitAsync(ct);
            return metadata;
        }
    }
}
