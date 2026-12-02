using Microsoft.EntityFrameworkCore;
using MySqlConnector;
using Tdn.Campaigns.WorldContent;

namespace Tdn.Campaigns.Persistence;

public sealed class EfWorldMaterialStore(CampaignDbContext db) : IWorldMaterialStore
{
    public Task<IReadOnlyList<WorldMaterial>> ListAsync(int campaignId, string kind, CancellationToken ct) => ListAsync(campaignId, "world", kind, ct);
    public async Task<IReadOnlyList<WorldMaterial>> ListAsync(int campaignId, string scope, string kind, CancellationToken ct)
    {
        var query = db.WorldMaterials.AsNoTracking().Where(x => x.CampaignId == campaignId && x.Scope == scope && x.Kind == kind);
        return await query.OrderBy(x => x.Title).ToArrayAsync(ct);
    }

    public Task<WorldMaterial?> GetAsync(int campaignId, string kind, Guid id, CancellationToken ct) =>
        GetAsync(campaignId, "world", kind, id, ct);
    public Task<WorldMaterial?> GetAsync(int campaignId, string scope, string kind, Guid id, CancellationToken ct) =>
        db.WorldMaterials.AsNoTracking().SingleOrDefaultAsync(x => x.CampaignId == campaignId && x.Scope == scope && x.Kind == kind && x.Id == id, ct);

    public async Task<WorldMaterial> CreateAsync(WorldMaterial material, CancellationToken ct)
    {
        db.WorldMaterials.Add(material);
        try { await db.SaveChangesAsync(ct); return material; }
        catch (DbUpdateException exception) when (IsDuplicate(exception)) { db.ChangeTracker.Clear(); throw new WorldMaterialDuplicateException(); }
    }

    public Task<bool> UpdateAsync(int campaignId, string kind, Guid id, string title, string description, string tags, bool isPublished, long expectedRevision, CancellationToken ct) =>
        UpdateAsync(campaignId, "world", kind, id, title, description, tags, isPublished, expectedRevision, ct);
    public async Task<bool> UpdateAsync(int campaignId, string scope, string kind, Guid id, string title, string description, string tags, bool isPublished, long expectedRevision, CancellationToken ct) =>
        await db.WorldMaterials.Where(x => x.CampaignId == campaignId && x.Scope == scope && x.Kind == kind && x.Id == id && x.MetadataRevision == expectedRevision)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.Title, title).SetProperty(x => x.Description, description).SetProperty(x => x.Tags, tags).SetProperty(x => x.IsPublished, isPublished).SetProperty(x => x.MetadataRevision, x => x.MetadataRevision + 1), ct)
            == 1;

    public Task<bool> DeleteAsync(int campaignId, string kind, Guid id, long expectedRevision, CancellationToken ct) =>
        DeleteAsync(campaignId, "world", kind, id, expectedRevision, ct);
    public async Task<bool> DeleteAsync(int campaignId, string scope, string kind, Guid id, long expectedRevision, CancellationToken ct) =>
        await db.WorldMaterials.Where(x => x.CampaignId == campaignId && x.Scope == scope && x.Kind == kind && x.Id == id && x.MetadataRevision == expectedRevision).ExecuteDeleteAsync(ct) == 1;

    private static bool IsDuplicate(Exception exception)
    {
        for (Exception? current = exception; current is not null; current = current.InnerException)
            if (current is MySqlException mysql && mysql.Number == 1062) return true;
        return false;
    }
}

public sealed class WorldMaterialDuplicateException : Exception { }
