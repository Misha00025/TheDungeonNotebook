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

    Task<IReadOnlyDictionary<string, int>> CountTypeUsageAsync(
        MaterialArea area,
        int campaignId,
        IReadOnlyList<string> removedKeys,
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

    Task SetAsync(
        MaterialArea area,
        int campaignId,
        MaterialSettings value,
        CancellationToken cancellationToken);
}

public sealed class SettingOptionInUseException(string key, int usageCount)
    : ApplicationFailureException(
        ApplicationFailureCategory.Conflict,
        "setting_option_in_use",
        "A material type that is still in use cannot be removed.")
{
    public string Key { get; } = key;
    public int UsageCount { get; } = usageCount;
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
