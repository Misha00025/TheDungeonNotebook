using Tdn.Campaigns.Campaigns;

namespace Tdn.Campaigns.Sheets;

public interface IResourceStore
{
    Task<TemplateMetadata?> GetTemplateAsync(int campaignId, CancellationToken cancellationToken);
    Task<bool> RenameTemplateAsync(int campaignId, string name, long expectedRevision, CancellationToken cancellationToken);
    Task<IReadOnlyList<CharacterMetadata>> ListCharactersAsync(int campaignId, CancellationToken cancellationToken);
    Task<CharacterMetadata?> GetCharacterAsync(int campaignId, Guid characterId, CancellationToken cancellationToken);
    Task<IReadOnlyList<CharacterMetadata>> ListCharactersForUserAsync(int campaignId, int userId, CancellationToken cancellationToken);
    Task<CharacterMetadata> CreateCharacterAsync(CharacterMetadata character, CancellationToken cancellationToken);
    Task<bool> UpdateCharacterAsync(int campaignId, Guid characterId, string name, Importance importance, long expectedRevision, CancellationToken cancellationToken);
    Task<bool> DeleteCharacterAsync(int campaignId, Guid characterId, long expectedRevision, Func<Task> cleanup, CancellationToken cancellationToken);
    Task<IReadOnlyList<CharacterAssignment>> ListAssignmentsAsync(int campaignId, Guid characterId, CancellationToken cancellationToken);
    Task<CharacterAssignment?> GetAssignmentAsync(int campaignId, Guid characterId, int userId, CancellationToken cancellationToken);
    Task<bool> IsCampaignMemberAsync(int campaignId, int userId, CancellationToken cancellationToken);
    Task<MemberUpdateResult> UpsertAssignmentAsync(int campaignId, Guid characterId, int userId, bool canWrite, long expectedRevision, CancellationToken cancellationToken);
    Task<bool> DeleteAssignmentAsync(int campaignId, Guid characterId, int userId, long expectedRevision, CancellationToken cancellationToken);
    Task<IReadOnlyList<FormulaMetadata>> ListFormulasAsync(int campaignId, CancellationToken cancellationToken);
    Task<FormulaMetadata?> GetFormulaAsync(int campaignId, Guid formulaId, CancellationToken cancellationToken);
    Task<FormulaMetadata> CreateFormulaAsync(FormulaMetadata formula, CancellationToken cancellationToken);
    Task<bool> RenameFormulaAsync(int campaignId, Guid formulaId, string name, long expectedRevision, CancellationToken cancellationToken);
    Task<bool> DeleteFormulaAsync(int campaignId, Guid formulaId, long expectedRevision, CancellationToken cancellationToken);
    Task<T> WithFormulaLocksAsync<T>(int campaignId, IReadOnlyCollection<Guid> formulaIds, Func<Task<T>> action, CancellationToken cancellationToken);
    Task<IReadOnlyList<ViewMetadata>> ListViewsAsync(int campaignId, CancellationToken cancellationToken);
    Task<ViewMetadata?> GetViewAsync(int campaignId, Guid viewId, CancellationToken cancellationToken);
    Task<ViewMetadata> CreateViewAsync(ViewMetadata view, CancellationToken cancellationToken);
    Task<bool> RenameViewAsync(int campaignId, Guid viewId, string name, long expectedRevision, CancellationToken cancellationToken);
    Task<bool> DeleteViewAsync(int campaignId, Guid viewId, long expectedRevision, CancellationToken cancellationToken);
}

public interface IBestiaryResourceStore
{
    Task<IReadOnlyList<BestiaryCreature>> ListCreaturesAsync(int campaignId, CancellationToken cancellationToken);
    Task<BestiaryCreature?> GetCreatureAsync(int campaignId, Guid id, CancellationToken cancellationToken);
    Task<BestiaryCreature> CreateCreatureAsync(BestiaryCreature creature, CancellationToken cancellationToken);
    Task<bool> RenameCreatureAsync(int campaignId, Guid id, string name, long expectedRevision, CancellationToken cancellationToken);
    Task<bool> DeleteCreatureAsync(int campaignId, Guid id, long expectedRevision, Func<Task> cleanup, CancellationToken cancellationToken);
}

public sealed class DuplicateResourceException : Exception
{
}

public sealed class ResourceStoreException : Exception
{
}
