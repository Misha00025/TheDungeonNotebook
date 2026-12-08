using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Catalog;

public sealed class SkillAppliedModifierProvider(
    ICharacterCatalogStore<SkillCatalog> skills,
    IContentStore content) : IAppliedModifierProvider
{
    public async Task<IReadOnlyList<AppliedModifier>> GetAppliedModifiersAsync(
        int campaignId,
        Guid characterId,
        CancellationToken cancellationToken)
    {
        var result = new List<AppliedModifier>();
        foreach (var skill in await skills.ListAsync(campaignId, characterId, cancellationToken))
        {
            ContentEnvelope<CharacterCatalogContent>? local;
            try
            {
                local = await content.GetAsync<CharacterCatalogContent>(
                    SkillCatalog.CharacterContentsCollection, campaignId, skill.Id, cancellationToken);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                throw ContentUnavailable(skill.Id);
            }

            if (local is null)
                throw ContentUnavailable(skill.Id);
            result.AddRange(local.Data.AppliedModifiers
                .Where(modifier => modifier is not null &&
                                   modifier.SourceKind == "Skill" &&
                                   modifier.SourceId == skill.Id));
        }
        return result;
    }

    private static DomainException ContentUnavailable(Guid id) =>
        new(503, "content_unavailable", "The content store does not contain the published resource.", id);
}
