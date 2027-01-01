using Tdn.Campaigns.Access;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Bestiary;

public sealed record GenerateCharacter(Guid CreatureId, string? Name, Importance? Importance);
public sealed record GenerationInventoryContent(IReadOnlyList<Guid> ItemIds, IReadOnlyList<Guid> SkillIds);

public sealed class GenerationOutcomeUnknownException(Guid characterId) : Exception
{
    public Guid CharacterId { get; } = characterId;
}

public interface IGenerationReceipts
{
    Task<CharacterFull> ExecuteAsync(
        Subject subject,
        int campaignId,
        GenerateCharacter request,
        Guid requestId,
        Func<Guid, Func<CancellationToken, Task>, CancellationToken, Task<CharacterFull>> publish,
        CancellationToken ct);
}

public interface IBestiaryGenerationStore
{
    Task<CharacterFull> WithGenerationLockAsync(
        int campaignId,
        Guid creatureId,
        Func<CancellationToken, Task<CharacterFull>> operation,
        Func<CancellationToken, Task> ensureLease,
        CancellationToken ct);
}

public interface IGenerationInventory
{
    Task<(GenerationChoices Items, GenerationChoices Skills)> ReadChoicesAsync(
        int campaignId, Guid creatureId, CancellationToken ct);

    Task<GenerationInventoryContent> PrepareAndRegisterAsync(
        Subject? subject,
        int campaignId,
        Guid characterId,
        IReadOnlyList<GenerationSelection> items,
        IReadOnlyList<GenerationSelection> skills,
        CancellationToken ct);

    Task CreateItemLocalContentAsync(int campaignId, Guid entryId, CancellationToken ct);
    Task CreateSkillLocalContentAsync(int campaignId, Guid entryId, CancellationToken ct);
}
