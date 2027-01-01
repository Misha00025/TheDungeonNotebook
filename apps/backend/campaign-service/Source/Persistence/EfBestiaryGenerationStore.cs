using System.Data;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Campaigns;

namespace Tdn.Campaigns.Persistence;

public sealed class EfBestiaryGenerationStore(CampaignDbContext db) : IBestiaryGenerationStore
{
    public Task<Tdn.Campaigns.Characters.CharacterFull> WithGenerationLockAsync(
        int campaignId,
        Guid creatureId,
        Func<CancellationToken, Task<Tdn.Campaigns.Characters.CharacterFull>> operation,
        Func<CancellationToken, Task> ensureLease,
        CancellationToken ct) =>
        EfCampaignGuard.ExecuteAsync(
            db,
            campaignId,
            RowLockMode.Exclusive,
            IsolationLevel.ReadCommitted,
            async (_, lockCt) =>
            {
                if (!await EfDefinitionRowLocks.LockTemplateAsync(db, campaignId, false, lockCt) ||
                    !await EfCatalogRecordOperations.LockAsync(db, "BestiaryCreature", "Id", campaignId, creatureId, lockCt))
                    throw new DomainException(404, "not_found", "The requested resource was not found.", creatureId);
                return await operation(lockCt);
            },
            ct,
            () => new DomainException(404, "not_found", "The requested resource was not found.", creatureId),
            ensureLease);
}
