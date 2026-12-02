namespace Tdn.Campaigns.WorldContent;

public interface IWorldMaterialStore
{
    Task<IReadOnlyList<WorldMaterial>> ListAsync(int campaignId, string kind, CancellationToken ct);
    Task<WorldMaterial?> GetAsync(int campaignId, string kind, Guid id, CancellationToken ct);
    Task<WorldMaterial> CreateAsync(WorldMaterial material, CancellationToken ct);
    Task<bool> UpdateAsync(int campaignId, string kind, Guid id, string title, string description, string tags, bool isPublished, long expectedRevision, CancellationToken ct);
    Task<bool> DeleteAsync(int campaignId, string kind, Guid id, long expectedRevision, CancellationToken ct);
    Task<IReadOnlyList<WorldMaterial>> ListAsync(int campaignId, string scope, string kind, CancellationToken ct) =>
        scope == "world" ? ListAsync(campaignId, kind, ct) : throw new NotSupportedException();
    Task<WorldMaterial?> GetAsync(int campaignId, string scope, string kind, Guid id, CancellationToken ct) =>
        scope == "world" ? GetAsync(campaignId, kind, id, ct) : throw new NotSupportedException();
    Task<bool> UpdateAsync(int campaignId, string scope, string kind, Guid id, string title, string description, string tags, bool isPublished, long expectedRevision, CancellationToken ct) =>
        scope == "world" ? UpdateAsync(campaignId, kind, id, title, description, tags, isPublished, expectedRevision, ct) : throw new NotSupportedException();
    Task<bool> DeleteAsync(int campaignId, string scope, string kind, Guid id, long expectedRevision, CancellationToken ct) =>
        scope == "world" ? DeleteAsync(campaignId, kind, id, expectedRevision, ct) : throw new NotSupportedException();
}
