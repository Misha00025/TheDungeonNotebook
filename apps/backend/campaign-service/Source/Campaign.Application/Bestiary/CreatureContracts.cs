using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Bestiary;

public sealed record CreatureFull(BestiaryCreature Metadata, CreatureData Data);
public sealed record CreatureCreate(string? Name, string? Description);
public sealed record CreatureUpdate(string? Name, string? Description);

public interface ICreatureAccess
{
    Task<BestiaryCreature> RequireAsync(Subject? subject, int campaignId, Guid creatureId, CancellationToken ct);
}

public interface ICreatureStore
{
    Task<NamedListPage<BestiaryCreature>> ListAsync(int campaignId, NamedListFilter filter, CancellationToken ct);
    Task<BestiaryCreature?> GetAsync(int campaignId, Guid creatureId, CancellationToken ct);
    void Add(BestiaryCreature metadata);
    Task<TResult> WithCampaignGuardAsync<TResult>(int campaignId, Func<CancellationToken, Task<TResult>> operation, CancellationToken ct);
    Task<TResult> WithCreatureLockAsync<TResult>(
        int campaignId,
        Guid creatureId,
        bool lockTemplate,
        Func<CancellationToken, Task<TResult>> operation,
        CancellationToken ct);
    Task DeleteAsync(BestiaryCreature creature, CancellationToken ct);
}

public interface ICreatureGroupCleanup
{
    Task DeleteItemGroupsAsync(int campaignId, Guid creatureId, CancellationToken ct);
    Task DeleteSkillGroupsAsync(int campaignId, Guid creatureId, CancellationToken ct);
}
