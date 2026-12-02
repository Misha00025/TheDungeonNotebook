using System.Data.Common;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Operations;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.WorldContent;

public sealed class WorldMaterialService(
    CampaignService campaigns,
    IWorldMaterialStore store,
    IOptions<WorldContentOptions> options,
    RedisOperationExecutor? operations = null)
{
    private readonly string root = Path.GetFullPath(options.Value.RootPath);
    private static readonly HashSet<string> WorldKinds = new(StringComparer.Ordinal) { "locations", "organizations", "lore" };
    private static readonly HashSet<string> SystemKinds = new(StringComparer.Ordinal) { "rules" };
    private static readonly JsonSerializerOptions FingerprintJsonOptions = new(JsonSerializerDefaults.Web);

    public Task DeleteCampaignBodiesAsync(int campaignId, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        var campaignDirectory = Path.Combine(root, campaignId.ToString(System.Globalization.CultureInfo.InvariantCulture));
        try { Directory.Delete(campaignDirectory, recursive: true); }
        catch (DirectoryNotFoundException) { }
        ct.ThrowIfCancellationRequested();
        return Task.CompletedTask;
    }

    public async Task<IReadOnlyList<WorldMaterialDto>> ListAsync(Subject? subject, int campaignId, string kind, string? search, CancellationToken ct)
        => await ListAsync(subject, campaignId, "world", kind, search, ct);

    public async Task<IReadOnlyList<WorldMaterialDto>> ListAsync(Subject? subject, int campaignId, string scope, string kind, string? search, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        RequireKind(scope, kind);
        var term = search?.Trim();
        return (await store.ListAsync(campaignId, scope, kind, ct))
            .Where(x => access.IsAdmin || x.IsPublished)
            .Select(ToDto)
            .Where(x => string.IsNullOrEmpty(term)
                || x.Title.Contains(term, StringComparison.OrdinalIgnoreCase)
                || x.Description.Contains(term, StringComparison.OrdinalIgnoreCase)
                || x.Tags.Any(tag => tag.Contains(term, StringComparison.OrdinalIgnoreCase)))
            .ToArray();
    }

    public async Task<WorldMaterialDto> GetAsync(Subject? subject, int campaignId, string kind, Guid id, CancellationToken ct)
        => await GetAsync(subject, campaignId, "world", kind, id, ct);

    public async Task<WorldMaterialDto> GetAsync(Subject? subject, int campaignId, string scope, string kind, Guid id, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        RequireKind(scope, kind);
        return ToDto(await RequireReadable(access, campaignId, scope, kind, id, ct));
    }

    public async Task<WorldMaterialCreatedDto> CreateAsync(Subject? subject, int campaignId, string kind, WorldMaterialCreateRequest request, CancellationToken ct)
        => await CreateAsync(subject, campaignId, "world", kind, request, ct);

    public async Task<WorldMaterialCreatedDto> CreateAsync(Subject? subject, int campaignId, string scope, string kind, WorldMaterialCreateRequest request, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        RequireKind(scope, kind);
        if (request.RequestId is not { } requestId || requestId == Guid.Empty) throw BadRequest("invalid_request_id", "A non-empty requestId is required.");
        Validate(request.Title, request.Description, request.Tags);
        if (request.Body is null) throw BadRequest("invalid_content", "body is required.");
        var fingerprint = Fingerprint(request.Title!, request.Description!, request.Tags!, request.Body);
        var operationExecutor = operations ?? throw new InvalidOperationException("The Redis operation executor is required for world-material creation.");
        return await operationExecutor.ExecuteAsync(
            CreationScope(scope, kind),
            campaignId,
            access.Subject,
            requestId,
            fingerprint,
            (resourceId, ensureLeaseAsync, token) => PublishCreationAsync(
                campaignId, scope, kind, request, requestId, resourceId, ensureLeaseAsync, token),
            ct);
    }

    public async Task<WorldMaterialCreationStatusDto> GetCreationStatusAsync(
        Subject? subject,
        int campaignId,
        string scope,
        string kind,
        Guid requestId,
        CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        RequireKind(scope, kind);
        var operationExecutor = operations ?? throw new InvalidOperationException("The Redis operation executor is required for world-material creation status.");
        var status = await operationExecutor.GetStatusAsync<WorldMaterialCreatedDto>(
            CreationScope(scope, kind), campaignId, access.Subject, requestId, ct);
        return new WorldMaterialCreationStatusDto(status.RequestId, status.State, status.Result);
    }

    private async Task<WorldMaterialCreatedDto> PublishCreationAsync(
        int campaignId,
        string scope,
        string kind,
        WorldMaterialCreateRequest request,
        Guid requestId,
        Guid resourceId,
        Func<CancellationToken, Task> ensureLeaseAsync,
        CancellationToken ct)
    {
        await ensureLeaseAsync(ct);
        using var held = await LockAsync(campaignId, resourceId, ct);
        if (await store.GetAsync(campaignId, scope, kind, resourceId, ct) is not null)
            throw new DomainException(409, "already_published", "The resource has already been published.", resourceId, requestId);
        var path = BodyPath(campaignId, resourceId);
        if (File.Exists(path))
            throw PreparedContent(resourceId, requestId);

        await ensureLeaseAsync(ct);
        var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            var bytes = Encoding.UTF8.GetBytes(request.Body!);
            await using (var file = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, 4096, true))
                await file.WriteAsync(bytes, ct);
            await ensureLeaseAsync(ct);
            try { File.Move(temp, path, false); }
            catch (IOException) when (File.Exists(path)) { throw PreparedContent(resourceId, requestId); }

            var entity = new WorldMaterial
            {
                Id = resourceId,
                CampaignId = campaignId,
                Scope = scope,
                Kind = kind,
                Title = request.Title!,
                Description = request.Description!,
                Tags = JsonSerializer.Serialize(request.Tags),
                IsPublished = false
            };
            await ensureLeaseAsync(ct);
            try
            {
                var created = await store.CreateAsync(entity, ct);
                return new(ToDto(created), Hash(bytes));
            }
            catch (WorldMaterialDuplicateException)
            {
                throw new DomainException(409, "already_published", "The resource has already been published.", resourceId, requestId);
            }
            catch (OperationCanceledException) { throw; }
            catch (Exception exception) when (exception is DbException or DbUpdateException or CampaignStoreException)
            {
                throw new DomainException(503, "publication_outcome_unknown", "The metadata publication outcome could not be confirmed.", resourceId, requestId);
            }
        }
        finally { if (File.Exists(temp)) File.Delete(temp); }
    }

    public async Task<WorldMaterialDto> UpdateAsync(Subject? subject, int campaignId, string kind, Guid id, WorldMaterialUpdateRequest request, CancellationToken ct)
        => await UpdateAsync(subject, campaignId, "world", kind, id, request, ct);

    public async Task<WorldMaterialDto> UpdateAsync(Subject? subject, int campaignId, string scope, string kind, Guid id, WorldMaterialUpdateRequest request, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        RequireKind(scope, kind);
        Validate(request.Title, request.Description, request.Tags);
        if (request.ExpectedRevision is not > 0) throw BadRequest("invalid_revision", "expectedRevision must be at least 1.");
        var current = await store.GetAsync(campaignId, scope, kind, id, ct) ?? throw NotFoundMaterial();
        if (current.MetadataRevision != request.ExpectedRevision) throw Conflict(id);
        if (!await store.UpdateAsync(campaignId, scope, kind, id, request.Title!, request.Description!, JsonSerializer.Serialize(request.Tags), request.IsPublished!.Value, request.ExpectedRevision.Value, ct))
            throw Conflict(id);
        return new(id, campaignId, kind, request.Title!, request.Description!, request.Tags!, request.IsPublished.Value, request.ExpectedRevision.Value + 1);
    }

    public async Task<WorldMaterialBodyDto> GetBodyAsync(Subject? subject, int campaignId, string kind, Guid id, CancellationToken ct)
        => await GetBodyAsync(subject, campaignId, "world", kind, id, ct);

    public async Task<WorldMaterialBodyDto> GetBodyAsync(Subject? subject, int campaignId, string scope, string kind, Guid id, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        RequireKind(scope, kind);
        await RequireReadable(access, campaignId, scope, kind, id, ct);
        var bytes = await File.ReadAllBytesAsync(BodyPath(campaignId, id), ct);
        return new(Encoding.UTF8.GetString(bytes), Hash(bytes));
    }

    public async Task<WorldMaterialBodyDto> UpdateBodyAsync(Subject? subject, int campaignId, string kind, Guid id, WorldMaterialBodyUpdateRequest request, CancellationToken ct)
        => await UpdateBodyAsync(subject, campaignId, "world", kind, id, request, ct);

    public async Task<WorldMaterialBodyDto> UpdateBodyAsync(Subject? subject, int campaignId, string scope, string kind, Guid id, WorldMaterialBodyUpdateRequest request, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        RequireKind(scope, kind);
        if (request.Body is null || string.IsNullOrEmpty(request.ExpectedVersion)) throw BadRequest("invalid_content", "body and expectedVersion are required.");
        using var held = await LockAsync(campaignId, id, ct);
        access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        await RequireReadable(access, campaignId, scope, kind, id, ct);
        var path = BodyPath(campaignId, id);
        var current = await File.ReadAllBytesAsync(path, ct);
        if (!string.Equals(Hash(current), request.ExpectedVersion, StringComparison.Ordinal)) throw Conflict(id);
        var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            await File.WriteAllBytesAsync(temp, Encoding.UTF8.GetBytes(request.Body), ct);
            File.Move(temp, path, true);
        }
        finally { if (File.Exists(temp)) File.Delete(temp); }
        var updated = await File.ReadAllBytesAsync(path, ct);
        return new(Encoding.UTF8.GetString(updated), Hash(updated));
    }

    public async Task<WorldMaterialSecretDto> GetSecretAsync(Subject? subject, int campaignId, string kind, Guid id, CancellationToken ct)
        => await GetSecretAsync(subject, campaignId, "world", kind, id, ct);

    public async Task<WorldMaterialSecretDto> GetSecretAsync(Subject? subject, int campaignId, string scope, string kind, Guid id, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        RequireKind(scope, kind);
        await RequireMaterial(campaignId, scope, kind, id, ct);
        var path = SecretPath(campaignId, id);
        if (!File.Exists(path)) return new(null, null);
        var bytes = await File.ReadAllBytesAsync(path, ct);
        return new(Encoding.UTF8.GetString(bytes), Hash(bytes));
    }

    public async Task<WorldMaterialBodyDto> UpdateSecretAsync(Subject? subject, int campaignId, string kind, Guid id, WorldMaterialSecretUpdateRequest request, CancellationToken ct)
        => await UpdateSecretAsync(subject, campaignId, "world", kind, id, request, ct);

    public async Task<WorldMaterialBodyDto> UpdateSecretAsync(Subject? subject, int campaignId, string scope, string kind, Guid id, WorldMaterialSecretUpdateRequest request, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        RequireKind(scope, kind);
        if (request.Body is null) throw BadRequest("invalid_content", "body is required.");
        if (request.ExpectedVersion is { Length: 0 }) throw BadRequest("invalid_content", "expectedVersion must not be empty.");
        using var held = await LockAsync(campaignId, id, ct);
        access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        await RequireMaterial(campaignId, scope, kind, id, ct);
        var path = SecretPath(campaignId, id);
        var exists = File.Exists(path);
        if (request.ExpectedVersion is null ? exists : !exists)
            throw SecretConflict(id);
        if (exists)
        {
            var current = await File.ReadAllBytesAsync(path, ct);
            if (!string.Equals(Hash(current), request.ExpectedVersion, StringComparison.Ordinal)) throw SecretConflict(id);
        }
        var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            await File.WriteAllBytesAsync(temp, Encoding.UTF8.GetBytes(request.Body), ct);
            File.Move(temp, path, true);
        }
        finally { if (File.Exists(temp)) File.Delete(temp); }
        var updated = await File.ReadAllBytesAsync(path, ct);
        return new(Encoding.UTF8.GetString(updated), Hash(updated));
    }

    public async Task DeleteSecretAsync(Subject? subject, int campaignId, string kind, Guid id, string? expectedVersion, CancellationToken ct)
        => await DeleteSecretAsync(subject, campaignId, "world", kind, id, expectedVersion, ct);

    public async Task DeleteSecretAsync(Subject? subject, int campaignId, string scope, string kind, Guid id, string? expectedVersion, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        RequireKind(scope, kind);
        if (string.IsNullOrEmpty(expectedVersion)) throw BadRequest("invalid_content", "A non-empty expectedVersion is required.");
        using var held = await LockAsync(campaignId, id, ct);
        access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        await RequireMaterial(campaignId, scope, kind, id, ct);
        var path = SecretPath(campaignId, id);
        if (!File.Exists(path)) throw SecretConflict(id);
        var current = await File.ReadAllBytesAsync(path, ct);
        if (!string.Equals(Hash(current), expectedVersion, StringComparison.Ordinal)) throw SecretConflict(id);
        File.Delete(path);
    }

    public async Task DeleteAsync(Subject? subject, int campaignId, string kind, Guid id, long expectedRevision, CancellationToken ct)
        => await DeleteAsync(subject, campaignId, "world", kind, id, expectedRevision, ct);

    public async Task DeleteAsync(Subject? subject, int campaignId, string scope, string kind, Guid id, long expectedRevision, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        RequireKind(scope, kind);
        if (expectedRevision < 1) throw BadRequest("invalid_revision", "expectedRevision must be at least 1.");
        using var held = await LockAsync(campaignId, id, ct);
        access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        if (!await store.DeleteAsync(campaignId, scope, kind, id, expectedRevision, ct))
        {
            if (await store.GetAsync(campaignId, scope, kind, id, ct) is null) throw NotFoundMaterial();
            throw Conflict(id);
        }
        File.Delete(BodyPath(campaignId, id));
        File.Delete(SecretPath(campaignId, id));
    }

    private async Task<WorldMaterial> RequireReadable(CampaignAccess access, int campaignId, string scope, string kind, Guid id, CancellationToken ct)
    {
        var material = await store.GetAsync(campaignId, scope, kind, id, ct) ?? throw NotFoundMaterial();
        return access.IsAdmin || material.IsPublished ? material : throw NotFoundMaterial();
    }

    private async Task<WorldMaterial> RequireMaterial(int campaignId, string scope, string kind, Guid id, CancellationToken ct) =>
        await store.GetAsync(campaignId, scope, kind, id, ct) ?? throw NotFoundMaterial();

    private async Task<FileStream> LockAsync(int campaignId, Guid id, CancellationToken ct)
    {
        var path = BodyPath(campaignId, id);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        while (true)
        {
            ct.ThrowIfCancellationRequested();
            try { return new FileStream(path + ".lock", FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); }
            catch (IOException) { await Task.Delay(50, ct); }
        }
    }

    private string BodyPath(int campaignId, Guid id) => Path.Combine(root, campaignId.ToString(System.Globalization.CultureInfo.InvariantCulture), id.ToString("N") + ".md");
    private string SecretPath(int campaignId, Guid id) => Path.Combine(root, campaignId.ToString(System.Globalization.CultureInfo.InvariantCulture), id.ToString("N") + ".gm.md");
    private static string Hash(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
    private static WorldMaterialDto ToDto(WorldMaterial item) => new(item.Id, item.CampaignId, item.Kind, item.Title, item.Description, JsonSerializer.Deserialize<string[]>(item.Tags)!, item.IsPublished, item.MetadataRevision);
    private static void RequireKind(string scope, string kind)
    {
        var allowed = scope switch { "world" => WorldKinds, "system" => SystemKinds, _ => null };
        if (allowed is null || !allowed.Contains(kind)) throw NotFoundMaterial();
    }
    private static void Validate(string? title, string? description, string[]? tags)
    {
        if (string.IsNullOrWhiteSpace(title)) throw BadRequest("invalid_title", "A non-whitespace title is required.");
        if (description is null || tags is null || tags.Any(string.IsNullOrEmpty)) throw BadRequest("invalid_content", "description and tags are required; tags must be non-empty strings.");
    }
    private static void EnsureAdmin(CampaignAccess access) { if (!access.IsAdmin) throw new DomainException(403, "forbidden", "The operation is not permitted."); }
    private static DomainException BadRequest(string code, string message) => new(400, code, message);
    private static DomainException Conflict(Guid id) => new(409, "revision_conflict", "The resource revision no longer matches.", id);
    private static DomainException SecretConflict(Guid id) => new(409, "revision_conflict", "The secret revision no longer matches.", id);
    private static DomainException PreparedContent(Guid resourceId, Guid requestId) => new(409, "content_already_prepared", "Content for this resource is already prepared.", resourceId, requestId);
    private static DomainException NotFoundMaterial() => new(404, "not_found", "The requested resource was not found.");
    private static string CreationScope(string scope, string kind) => scope == "world"
        ? $"world.{kind}.create"
        : "system.rules.create";
    private static string Fingerprint(string title, string description, string[] tags, string body)
    {
        var payload = JsonSerializer.SerializeToElement(new { title, description, tags, body }, FingerprintJsonOptions);
        return CanonicalJsonFingerprint.Compute(payload);
    }
}
