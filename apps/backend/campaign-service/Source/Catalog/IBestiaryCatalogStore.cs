namespace Tdn.Campaigns.Catalog;

public interface IBestiaryCatalogStore<TCatalog> where TCatalog : ICatalogType
{
    Task<IReadOnlyList<BestiaryCatalogChoice<TCatalog>>> ListAsync(int campaignId, Guid creatureId, CancellationToken ct);
    Task<BestiaryCatalogChoice<TCatalog>?> GetAsync(int campaignId, Guid creatureId, Guid id, CancellationToken ct);
    Task<BestiaryCatalogChoice<TCatalog>> CreateAsync(BestiaryCatalogChoice<TCatalog> choice, CancellationToken ct);
    Task<bool> UpdateQuantityAsync(int campaignId, Guid creatureId, Guid id, decimal? quantity, long revision, CancellationToken ct);
    Task<bool> UpdateChanceAsync(int campaignId, Guid creatureId, Guid id, double? chance, long revision, CancellationToken ct);
    Task<bool> DeleteAsync(int campaignId, Guid creatureId, Guid id, long revision, CancellationToken ct);
    Task DeleteByDefinitionAsync(int campaignId, Guid definitionId, CancellationToken ct);
    Task<TResult> WithLocksAsync<TResult>(int campaignId, Guid definitionId, Guid creatureId, Func<Task<TResult>> action, CancellationToken ct);
    Task<TResult> WithLocksAsync<TResult>(int campaignId, IReadOnlyCollection<Guid> definitionIds, Guid creatureId, Func<Task<TResult>> action, CancellationToken ct);
}
