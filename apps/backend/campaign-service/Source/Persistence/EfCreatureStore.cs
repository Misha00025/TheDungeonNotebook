using System.Data;
using Microsoft.EntityFrameworkCore;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

public sealed class EfCreatureStore(CampaignDbContext db) : ICreatureStore
{
    public async Task<NamedListPage<BestiaryCreature>> ListAsync(int campaignId, NamedListFilter filter, CancellationToken ct)
    {
        var result = await EfListQuery.ReadAsync(
            EfListQuery.Named<BestiaryCreature>(db, campaignId, filter.Search),
            filter.Range,
            filter.SortById,
            creature => creature.Name,
            creature => creature.Id,
            ct);
        return new NamedListPage<BestiaryCreature>(result.Items, result.Total);
    }

    public Task<BestiaryCreature?> GetAsync(int campaignId, Guid creatureId, CancellationToken ct)
    {
        var query = db.BestiaryCreatures.AsQueryable();
        if (db.Database.CurrentTransaction is null)
            query = query.AsNoTracking();
        return query.SingleOrDefaultAsync(creature => creature.CampaignId == campaignId && creature.Id == creatureId, ct);
    }

    public void Add(BestiaryCreature metadata) => db.BestiaryCreatures.Add(metadata);

    public Task<TResult> WithCampaignGuardAsync<TResult>(
        int campaignId, Func<CancellationToken, Task<TResult>> operation, CancellationToken ct) =>
        EfCampaignGuard.ExecuteAsync(
            db, campaignId, RowLockMode.Shared, IsolationLevel.ReadCommitted,
            (_, lockCt) => operation(lockCt), ct,
            () => new ApplicationFailureException(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found."));

    public Task<TResult> WithCreatureLockAsync<TResult>(
        int campaignId, Guid creatureId, bool lockTemplate, Func<CancellationToken, Task<TResult>> operation, CancellationToken ct) =>
        EfCampaignGuard.WithSheetOwnerAsync(db, campaignId, creatureId, "BestiaryCreature", lockTemplate, operation, ct);

    public async Task DeleteAsync(BestiaryCreature creature, CancellationToken ct)
    {
        await db.BestiaryItems.Where(choice => choice.CampaignId == creature.CampaignId && choice.CreatureId == creature.Id).ExecuteDeleteAsync(ct);
        await db.BestiarySkills.Where(choice => choice.CampaignId == creature.CampaignId && choice.CreatureId == creature.Id).ExecuteDeleteAsync(ct);
        db.BestiaryCreatures.Remove(creature);
    }
}
