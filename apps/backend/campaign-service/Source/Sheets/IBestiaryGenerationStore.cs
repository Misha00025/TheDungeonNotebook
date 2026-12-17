using Tdn.Campaigns.Catalog;

namespace Tdn.Campaigns.Sheets;

public sealed record BestiaryGenerationSource(
    BestiaryCreature Creature,
    IReadOnlyList<BestiaryCatalogChoice<ItemCatalog>> Items,
    IReadOnlyList<BestiaryCatalogChoice<SkillCatalog>> Skills);

public interface IBestiaryGenerationStore
{
    Task<CharacterMetadataDto> ExecuteAsync(
        int campaignId,
        Guid creatureId,
        Func<IBestiaryGenerationSession, Task<CharacterMetadataDto>> action,
        CancellationToken ct);
}

public interface IBestiaryGenerationSession
{
    Task<BestiaryGenerationSource> ReadSourceAsync(CancellationToken ct);
    Task LockDefinitionsAsync(IReadOnlyCollection<Guid> itemIds, IReadOnlyCollection<Guid> skillIds, CancellationToken ct);
    Task<CharacterMetadata> PublishAsync(
        CharacterMetadata metadata,
        IReadOnlyList<CharacterCatalogEntry<ItemCatalog>> items,
        IReadOnlyList<CharacterCatalogEntry<SkillCatalog>> skills,
        Func<CancellationToken, Task> ensureLeaseAsync,
        CancellationToken ct);
}
