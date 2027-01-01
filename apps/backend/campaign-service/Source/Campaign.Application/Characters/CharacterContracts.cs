using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Characters;

public sealed record CharacterAccess(CharacterMetadata Metadata, bool CanWrite, bool CanManageAccess);
public sealed record CharacterFull(CharacterMetadata Metadata, CharacterPermissions Permissions, CharacterData Data);
public sealed record CharacterPermissions(bool CanWrite, bool CanManageAccess);
public sealed record CharacterGrant(int UserId, bool CanWrite);
public sealed record CharacterAssignmentResult(CharacterGrant Assignment, bool Created);
public sealed record CharacterCreate(string? Name, string? Description, Importance? Importance);
public sealed record CharacterUpdate(string? Name, string? Description, Importance? Importance);

public interface ICharacterAccess
{
    Task<CharacterAccess> RequireAsync(Subject? subject, int campaignId, Guid characterId, bool write, CancellationToken ct);
}

public interface ICharacterStore
{
    Task<NamedListPage<CharacterMetadata>> ListAsync(int campaignId, int? userId, Importance? importance, NamedListFilter filter, CancellationToken ct);
    Task<CharacterMetadata?> GetAsync(int campaignId, Guid characterId, CancellationToken ct);
    Task<CharacterGrant?> GetAssignmentAsync(int campaignId, Guid characterId, int userId, CancellationToken ct);
    Task<IReadOnlyList<CharacterGrant>> ListAssignmentsAsync(int campaignId, Guid characterId, CancellationToken ct);
    void Add(CharacterMetadata metadata);
    Task<TResult> WithCampaignGuardAsync<TResult>(int campaignId, Func<CancellationToken, Task<TResult>> operation, CancellationToken ct);
    Task<TResult> WithCharacterLockAsync<TResult>(int campaignId, Guid characterId, bool lockTemplate, Func<CancellationToken, Task<TResult>> operation, CancellationToken ct);
    Task<CharacterAssignmentResult> PutAssignmentAsync(int campaignId, Guid characterId, int userId, bool canWrite, Func<CancellationToken, Task> authorize, CancellationToken ct);
    Task DeleteAssignmentAsync(int campaignId, Guid characterId, int userId, Func<CancellationToken, Task> authorize, CancellationToken ct);
    Task<CharacterDeleteResult> DeleteCharacterAsync(int campaignId, Guid characterId, Func<CancellationToken, Task> authorize, CancellationToken ct);
}

public sealed record CharacterDeleteResult(Guid CharacterId, IReadOnlyList<Guid> ItemIds, IReadOnlyList<Guid> SkillIds);

public interface ICharacterCleanup
{
    Task DeleteCharacterDataAsync(Guid characterId, CancellationToken ct);
    Task DeleteCharacterPageAsync(int campaignId, Guid characterId, CancellationToken ct);
    Task DeleteItemContentsAsync(int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken ct);
    Task DeleteSkillContentsAsync(int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken ct);
}
