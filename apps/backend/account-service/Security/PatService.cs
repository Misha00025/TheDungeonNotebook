using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Tdn.Accounts.Persistence;

namespace Tdn.Accounts.Security;

public sealed record PatMetadata(Guid Id, string Name, DateTimeOffset CreatedAt, int? CampaignId, string[] Permissions);
public sealed record PatCreated(string Token, Guid Id, string Name, DateTimeOffset CreatedAt, int? CampaignId, string[] Permissions);
public sealed record PatValidation(bool Valid, int? AccountId = null, int? CampaignId = null, string[]? Permissions = null);

public sealed class PatService(AccountsDbContext db, TimeProvider timeProvider)
{
    private static readonly string[] Grants =
    [
        "characters.read", "characters.create", "characters.update", "characters.delete",
        "world.read", "world.create", "world.update", "world.delete",
        "system.read", "system.create", "system.update", "system.delete",
        "catalog.read", "catalog.create", "catalog.update", "catalog.delete"
    ];
    private static readonly HashSet<string> GrantSet = new(Grants, StringComparer.Ordinal);
    public static IReadOnlyList<string> AvailableGrants => Grants;

    public async Task<PatCreated> CreateAsync(int accountId, string name, int? campaignId, string[] permissions, CancellationToken ct)
    {
        var normalizedName = name?.Trim();
        if (string.IsNullOrEmpty(normalizedName) || campaignId is <= 0 || !TryNormalizePermissions(permissions, out var normalized))
            throw new ArgumentException("Invalid PAT request");
        var token = "tdn_pat_" + Base64UrlEncoder(RandomNumberGenerator.GetBytes(32));
        var entity = new PersonalAccessToken
        {
            Id = Guid.NewGuid(), AccountId = accountId, Name = normalizedName, CreatedAt = timeProvider.GetUtcNow(),
            CampaignId = campaignId, Permissions = normalized, SecretHash = Hash(token)
        };
        db.PersonalAccessTokens.Add(entity);
        await db.SaveChangesAsync(ct);
        return new(token, entity.Id, entity.Name, entity.CreatedAt, entity.CampaignId, entity.Permissions);
    }

    public async Task<IReadOnlyList<PatMetadata>> ListAsync(int accountId, CancellationToken ct) =>
        await db.PersonalAccessTokens.AsNoTracking().Where(x => x.AccountId == accountId)
            .OrderBy(x => x.CreatedAt).Select(x => new PatMetadata(x.Id, x.Name, x.CreatedAt, x.CampaignId, x.Permissions)).ToListAsync(ct);

    public async Task<bool> ReplacePermissionsAsync(int accountId, Guid id, string[] permissions, CancellationToken ct)
    {
        if (!TryNormalizePermissions(permissions, out var normalized)) throw new ArgumentException("Invalid PAT request");
        var entity = await db.PersonalAccessTokens.SingleOrDefaultAsync(x => x.Id == id && x.AccountId == accountId, ct);
        if (entity is null) return false;
        entity.Permissions = normalized;
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task RevokeAsync(int accountId, Guid id, CancellationToken ct)
    {
        await db.PersonalAccessTokens.Where(x => x.Id == id && x.AccountId == accountId).ExecuteDeleteAsync(ct);
    }

    public async Task<PatValidation> ValidateAsync(string token, CancellationToken ct)
    {
        if (!IsExactToken(token)) return new(false);
        var hash = Hash(token);
        var record = await db.PersonalAccessTokens.AsNoTracking().Where(x => x.SecretHash == hash)
            .Select(x => new { x.AccountId, x.CampaignId, x.Permissions }).SingleOrDefaultAsync(ct);
        return record is null ? new(false) : new(true, record.AccountId, record.CampaignId, record.Permissions);
    }

    public static bool TryNormalizePermissions(string[]? permissions, out string[] normalized)
    {
        normalized = [];
        if (permissions is null || permissions.Length == 0 || permissions.Any(p => !GrantSet.Contains(p))) return false;
        normalized = permissions.Distinct(StringComparer.Ordinal).ToArray();
        return normalized.Length > 0;
    }

    private static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))).ToLowerInvariant();
    private static string Base64UrlEncoder(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    private static bool IsExactToken(string token)
    {
        if (!token.StartsWith("tdn_pat_", StringComparison.Ordinal) || token.Length != 51) return false;
        var encoded = token[8..];
        if (encoded.Any(c => !(c is >= 'A' and <= 'Z' or >= 'a' and <= 'z' or >= '0' and <= '9' or '-' or '_'))) return false;
        try
        {
            var bytes = Convert.FromBase64String(encoded.Replace('-', '+').Replace('_', '/') + "=");
            return bytes.Length == 32 && Base64UrlEncoder(bytes) == encoded;
        }
        catch (FormatException) { return false; }
    }
}
