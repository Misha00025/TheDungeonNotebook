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
        await DeleteResourceAsync(
            campaignId,
            characterId,
            expectedRevision,
            () => sheets.EnsureAdminAsync(subject, campaignId, ct),
            async () => (await resources.GetCharacterAsync(campaignId, characterId, ct))?.MetadataRevision,
            cleanup => resources.DeleteCharacterAsync(campaignId, characterId, expectedRevision, cleanup, ct),
            async () =>
            {
                foreach (var entry in await items.ListAsync(campaignId, characterId, ct))
                    await DeleteOwnedContentAsync(content, ItemCatalog.CharacterContentsCollection, campaignId, entry.Id, ct);
                foreach (var entry in await skills.ListAsync(campaignId, characterId, ct))
                    await DeleteOwnedContentAsync(content, SkillCatalog.CharacterContentsCollection, campaignId, entry.Id, ct);
                await DeleteOwnedContentAsync(content, "characterSheets", campaignId, characterId, ct);
            },
            "character",
            ct);
    }

    internal static async Task DeleteResourceAsync(
        int campaignId,
        Guid resourceId,
        long expectedRevision,
        Func<Task> ensureAdminAsync,
        Func<Task<long?>> getRevisionAsync,
        Func<Func<Task>, Task<bool>> deleteAsync,
        Func<Task> cleanupAsync,
        string resourceName,
        CancellationToken ct)
    {
        if (expectedRevision < 1)
            throw new DomainException(400, "invalid_revision", "expectedRevision must be at least 1.");
        await ensureAdminAsync();
        var currentRevision = await getRevisionAsync();
        if (currentRevision is null) throw NotFound(resourceId);
        if (currentRevision.Value != expectedRevision) throw Conflict(resourceId);
        try
        {
            var deleted = await deleteAsync(cleanupAsync);
            if (!deleted)
            {
                if (await getRevisionAsync() is null) throw NotFound(resourceId);
                throw Conflict(resourceId);
            }
        }
        catch (OperationCanceledException) { throw; }
        catch (DomainException) { throw; }
        catch (Exception)
        {
            throw new DomainException(503, "deletion_outcome_unknown", $"The {resourceName} deletion outcome could not be confirmed.", resourceId);
        }
    }

    internal static async Task DeleteOwnedContentAsync(IContentStore content, string collection, int campaignId, Guid resourceId, CancellationToken ct)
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
