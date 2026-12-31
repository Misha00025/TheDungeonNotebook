using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;

namespace Tdn.Campaigns.Materials;

public sealed record MaterialListQuery(
    string? Search = null,
    string? TypeKey = null,
    string? Tag = null,
    string? Sort = null,
    string? Order = null,
    int? Offset = null,
    int? Limit = null);

public enum MaterialSort
{
    Title,
    Id
}

public sealed record MaterialListFilter(
    int CampaignId,
    bool IsAdmin,
    string? Search,
    string? TypeKey,
    string? Tag,
    MaterialSort Sort,
    ListRange Range);

public sealed record MaterialPage(IReadOnlyList<Material> Items, int Total);

public enum MaterialDocument
{
    Content,
    Secrets
}

public interface IMaterialStore
{
    Task<MaterialPage> ListAsync(
        MaterialArea area,
        MaterialListFilter filter,
        CancellationToken cancellationToken);

    Task<Material?> GetAsync(
        MaterialArea area,
        int campaignId,
        Guid materialId,
        bool isAdmin,
        CancellationToken cancellationToken);

    void Add(Material material);

    void Remove(Material material);

    Task<TResult> WithCampaignLockAsync<TResult>(
        int campaignId,
        Func<CancellationToken, Task<TResult>> operation,
        CancellationToken cancellationToken);
}

public interface IMaterialSettingsStore
{
    Task<MaterialSettings?> GetAsync(
        MaterialArea area,
        int campaignId,
        CancellationToken cancellationToken);
}

public interface IMaterialFiles
{
    Task<byte[]> ReadAsync(
        MaterialArea area,
        int campaignId,
        Guid materialId,
        MaterialDocument document,
        CancellationToken cancellationToken);

    Task<IMaterialFileStage> PrepareAsync(
        MaterialArea area,
        int campaignId,
        Guid materialId,
        MaterialDocument document,
        byte[] content,
        CancellationToken cancellationToken);

    Task DeleteAsync(
        MaterialArea area,
        int campaignId,
        Guid materialId,
        MaterialDocument document,
        CancellationToken cancellationToken);
}

public interface IMaterialFileStage : IDisposable
{
    void Publish();
}
