using Tdn.Campaigns.Access;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Campaigns;

namespace Tdn.Campaigns.Sheets;

public sealed class CharacterDeletionService(
    SheetService sheets,
    IResourceStore resources,
    ICharacterCatalogStore<ItemCatalog> items,
    ICharacterCatalogStore<SkillCatalog> skills,
    IContentStore content)
{
    public async Task DeleteAsync(Subject? subject, int campaignId, Guid characterId, long expectedRevision, CancellationToken ct)
    {
        if (expectedRevision < 1)
            throw new DomainException(400, "invalid_revision", "expectedRevision must be at least 1.");
        await sheets.EnsureAdminAsync(subject, campaignId, ct);
        var character = await resources.GetCharacterAsync(campaignId, characterId, ct);
        if (character is null) throw NotFound(characterId);
        if (character.MetadataRevision != expectedRevision) throw Conflict(characterId);

        try
        {
            var deleted = await resources.DeleteCharacterAsync(campaignId, characterId, expectedRevision, async () =>
            {
                foreach (var entry in await items.ListAsync(campaignId, characterId, ct))
                    await DeleteLocalAsync(ItemCatalog.CharacterContentsCollection, campaignId, entry.Id, ct);
                foreach (var entry in await skills.ListAsync(campaignId, characterId, ct))
                    await DeleteLocalAsync(SkillCatalog.CharacterContentsCollection, campaignId, entry.Id, ct);
                await DeleteLocalAsync("characterSheets", campaignId, characterId, ct);
            }, ct);
            if (!deleted)
            {
                if (await resources.GetCharacterAsync(campaignId, characterId, ct) is null) throw NotFound(characterId);
                throw Conflict(characterId);
            }
        }
        catch (OperationCanceledException) { throw; }
        catch (DomainException) { throw; }
        catch (Exception)
        {
            throw new DomainException(503, "deletion_outcome_unknown", "The character deletion outcome could not be confirmed.", characterId);
        }
    }

    private async Task DeleteLocalAsync(string collection, int campaignId, Guid resourceId, CancellationToken ct)
    {
        while (true)
        {
            var current = await content.GetAsync<object>(collection, campaignId, resourceId, ct);
            if (current is null) return;
            if (await content.DeleteAsync(collection, campaignId, resourceId, current.ContentRevision, ct)) return;
        }
    }

    private static DomainException NotFound(Guid id) => new(404, "not_found", "The requested resource was not found.", id);
    private static DomainException Conflict(Guid id) => new(409, "revision_conflict", "The resource revision no longer matches.", id);
}
