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
        var entries = await skills.ListAsync(campaignId, characterId, cancellationToken);
        IReadOnlyList<ContentEnvelope<CharacterCatalogContent>> contents;
        try
        {
            contents = await content.GetManyAsync<CharacterCatalogContent>(
                SkillCatalog.CharacterContentsCollection, campaignId, entries.Select(skill => skill.Id).ToArray(), cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            throw ContentUnavailable(entries.FirstOrDefault()?.Id ?? Guid.Empty);
        }

        var byId = contents.ToDictionary(contentEnvelope => contentEnvelope.ResourceId);
        foreach (var skill in entries)
        {
            if (!byId.TryGetValue(skill.Id, out var local))
                throw ContentUnavailable(skill.Id);
            foreach (var modifier in local.Data.AppliedModifiers)
            {
                if (modifier is null || modifier.SourceKind != "Skill" || modifier.SourceId != skill.Id)
                    continue;
                result.Add(modifier);
            }
        }
        return result;
    }

    private static DomainException ContentUnavailable(Guid id) =>
        new(503, "content_unavailable", "The content store does not contain the published resource.", id);
}
