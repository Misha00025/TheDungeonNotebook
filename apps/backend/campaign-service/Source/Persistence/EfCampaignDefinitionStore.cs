using System.Data;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

public sealed class EfCampaignDefinitionStore(CampaignDbContext db) : ICampaignDefinitionStore
{
    public Task<TResult> WithCampaignGuardAsync<TResult>(
        int campaignId, bool exclusive,
        Func<ICampaignDefinitionTransaction, CancellationToken, Task<TResult>> operation,
        CancellationToken cancellationToken) =>
        EfCampaignGuard.ExecuteAsync(db, campaignId,
            exclusive ? RowLockMode.Exclusive : RowLockMode.Shared,
            IsolationLevel.ReadCommitted,
            (_, ct) => operation(new Transaction(db), ct),
            cancellationToken,
            () => new ApplicationFailureException(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found."));

    public Task<TemplateMetadata?> GetTemplateMetadataAsync(int campaignId, CancellationToken cancellationToken) =>
        Read(() => db.TemplateMetadata.AsNoTracking().SingleOrDefaultAsync(x => x.CampaignId == campaignId, cancellationToken));

    public Task<FormulaMetadata?> GetFormulaMetadataAsync(int campaignId, Guid id, CancellationToken cancellationToken) =>
        Read(() => db.FormulaMetadata.AsNoTracking().SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.Id == id, cancellationToken));

    public Task<ViewMetadata?> GetViewMetadataAsync(int campaignId, Guid id, CancellationToken cancellationToken) =>
        Read(() => db.ViewMetadata.AsNoTracking().SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.Id == id, cancellationToken));

    public async Task<NamedListPage<ViewMetadata>> ListViewMetadataAsync(
        int campaignId, NamedListFilter filter, CancellationToken cancellationToken) =>
        await Read(async () =>
        {
            var query = EfListQuery.Named<ViewMetadata>(db, campaignId, filter.Search);
            var page = await EfListQuery.ReadAsync(
                query, filter.Range, filter.SortById, view => view.Name, view => view.Id, cancellationToken);
            return new NamedListPage<ViewMetadata>(page.Items, page.Total);
        });

    public async Task<NamedListPage<FormulaMetadata>> ListFormulaMetadataAsync(
        int campaignId, NamedListFilter filter, CancellationToken cancellationToken) =>
        await Read(async () =>
        {
            var query = EfListQuery.Named<FormulaMetadata>(db, campaignId, filter.Search);
            var page = await EfListQuery.ReadAsync(
                query, filter.Range, filter.SortById, formula => formula.Name, formula => formula.Id, cancellationToken);
            return new NamedListPage<FormulaMetadata>(page.Items, page.Total);
        });

    private static async Task<T> Read<T>(Func<Task<T>> query)
    {
        try { return await query(); }
        catch (Exception exception) when (exception is DbException or DbUpdateException)
        {
            throw new CampaignStoreException(writeOutcomeUnknown: false);
        }
    }

    internal sealed class Transaction(CampaignDbContext db) : ICampaignDefinitionTransaction
    {
        public Task<bool> LockTemplateAsync(int campaignId, bool exclusive, CancellationToken cancellationToken) =>
            EfDefinitionRowLocks.LockTemplateAsync(db, campaignId, exclusive, cancellationToken);

        public Task<IReadOnlySet<Guid>> LockFormulasAsync(int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken) =>
            EfDefinitionRowLocks.LockFormulasAsync(db, campaignId, ids, cancellationToken);

        public Task<TemplateMetadata?> GetTemplateMetadataAsync(int campaignId, CancellationToken cancellationToken) =>
            db.TemplateMetadata.SingleOrDefaultAsync(x => x.CampaignId == campaignId, cancellationToken);

        public Task<FormulaMetadata?> GetFormulaMetadataAsync(int campaignId, Guid id, CancellationToken cancellationToken) =>
            db.FormulaMetadata.SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.Id == id, cancellationToken);

        public Task<bool> LockViewAsync(int campaignId, Guid id, CancellationToken cancellationToken) =>
            EfCatalogRecordOperations.LockAsync(db, "View", "Id", campaignId, id, cancellationToken);

        public Task<ViewMetadata?> GetViewMetadataAsync(int campaignId, Guid id, CancellationToken cancellationToken) =>
            db.ViewMetadata.SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.Id == id, cancellationToken);

        public async Task<bool> AreViewsOwnedAsync(int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken)
        {
            var distinct = ids.Distinct().ToArray();
            return distinct.Length == 0 ||
                await db.ViewMetadata.CountAsync(x => x.CampaignId == campaignId && distinct.Contains(x.Id), cancellationToken) == distinct.Length;
        }

        public void AddView(ViewMetadata metadata) => db.ViewMetadata.Add(metadata);

        public void RemoveView(ViewMetadata metadata) => db.ViewMetadata.Remove(metadata);

        public void AddFormula(FormulaMetadata metadata) => db.FormulaMetadata.Add(metadata);

        public void RemoveFormula(FormulaMetadata metadata) => db.FormulaMetadata.Remove(metadata);
    }
}
