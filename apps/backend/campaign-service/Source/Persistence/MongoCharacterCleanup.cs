using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

public sealed class MongoCharacterCleanup(
    ISheetDataStore sheetData,
    IMarkdownFiles markdown,
    MongoContentStore content) : ICharacterCleanup
{
    public Task DeleteCharacterDataAsync(Guid characterId, CancellationToken ct) =>
        sheetData.DeleteCharacterAsync(characterId, ct);

    public Task DeleteCharacterPageAsync(int campaignId, Guid characterId, CancellationToken ct) =>
        markdown.DeleteAsync(new MarkdownPage(campaignId, characterId, MarkdownOwner.Character), ct);

    public Task DeleteItemContentsAsync(int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken ct) =>
        content.DeleteManyAsync(ItemCatalog.CharacterContentsCollection, campaignId, ids, ct);

    public Task DeleteSkillContentsAsync(int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken ct) =>
        content.DeleteManyAsync(SkillCatalog.CharacterContentsCollection, campaignId, ids, ct);
}
