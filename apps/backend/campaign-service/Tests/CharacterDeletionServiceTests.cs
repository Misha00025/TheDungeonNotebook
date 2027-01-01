using System.Text;
using System.Text.Json;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;
using FieldValueType = Tdn.Campaigns.Sheets.ValueType;

namespace CampaignService.Tests;

public sealed class CharacterDeletionServiceTests
{
    private static readonly Subject Admin = new(SubjectType.Admin, 9);
    private static readonly Subject Member = new(SubjectType.User, 200);

    [Fact]
    public async Task DeleteCharacterRemovesOwnedDataAndPreservesSharedCatalogAndOtherCharacter()
    {
        var shared = SheetServiceTests.CreateFixture();
        var items = CharacterCatalogTestFixture<ItemCatalog>.Create(shared);
        var skills = CharacterCatalogTestFixture<SkillCatalog>.Create(shared);
        var characterId = await items.AddCharacterAsync();
        var otherCharacterId = await items.AddCharacterAsync();
        await shared.Templates.PutDataAsync(Admin, 7,
            new TemplateDataChange([new BaseDefinition("value", "Value", "", FieldValueType.Integer,
                JsonSerializer.SerializeToElement(1), [])], []), default);
        await shared.Editing.PatchFieldsAsync(Admin, 7, SheetOwner.Character, characterId,
            [new FieldChange("value", JsonSerializer.SerializeToElement(7))], default);
        await shared.Editing.PatchFieldsAsync(Admin, 7, SheetOwner.Character, otherCharacterId,
            [new FieldChange("value", JsonSerializer.SerializeToElement(8))], default);
        var targetPage = Encoding.UTF8.GetBytes("# target sheet");
        var otherPage = Encoding.UTF8.GetBytes("# other sheet");
        await shared.Editing.PutDocumentAsync(Admin, 7, SheetOwner.Character, characterId, targetPage, default);
        await shared.Editing.PutDocumentAsync(Admin, 7, SheetOwner.Character, otherCharacterId, otherPage, default);
        var itemDefinition = await items.CreateDefinitionAsync(unit: QuantityUnit.Single);
        var skillDefinition = await skills.CreateDefinitionAsync();
        var itemRequest = Guid.NewGuid();
        var ownedItem = await items.Service.CreateOwnAsync(Member, 7, characterId, new CharacterCatalogCreateRequest
        {
            RequestId = itemRequest,
            Definition = new CharacterCatalogDefinitionInput
            {
                Name = "Character-created item", IsHidden = true, QuantityUnit = QuantityUnit.Single,
                AllowNegative = false, Description = "Shared definition", Attributes = []
            },
            Quantity = 1,
            Attributes = []
        }, default);

        var targetItem = await items.Service.AddAsync(Admin, 7, characterId, ItemRequest(Guid.NewGuid(), itemDefinition.Entry.Id), default);
        var otherItem = await items.Service.AddAsync(Admin, 7, otherCharacterId, ItemRequest(Guid.NewGuid(), itemDefinition.Entry.Id), default);
        var targetSkill = await skills.Service.AddAsync(Admin, 7, characterId, SkillRequest(Guid.NewGuid(), skillDefinition.Entry.Id), default);
        var otherSkill = await skills.Service.AddAsync(Admin, 7, otherCharacterId, SkillRequest(Guid.NewGuid(), skillDefinition.Entry.Id), default);
        Assert.Equal(7, shared.Data.Characters[characterId].BaseValues.Single().Value.GetInt64());
        Assert.Equal(8, shared.Data.Characters[otherCharacterId].BaseValues.Single().Value.GetInt64());
        Assert.Equal(targetPage, await shared.Files.ReadAsync(new MarkdownPage(7, characterId, MarkdownOwner.Character), default));
        Assert.Equal(otherPage, await shared.Files.ReadAsync(new MarkdownPage(7, otherCharacterId, MarkdownOwner.Character), default));

        shared.Resources.DeleteCharacterDependents = (campaignId, id) =>
        {
            var itemIds = items.Store.Entries
                .Where(x => x.CampaignId == campaignId && x.CharacterId == id)
                .Select(x => x.Id).ToArray();
            var skillIds = skills.Store.Entries
                .Where(x => x.CampaignId == campaignId && x.CharacterId == id)
                .Select(x => x.Id).ToArray();
            items.Store.DeleteCharacterOwnedRows(campaignId, id);
            skills.Store.DeleteCharacterOwnedRows(campaignId, id);
            return new CharacterDeleteResult(id, itemIds, skillIds);
        };
        await shared.Characters.DeleteAsync(Admin, 7, characterId, default);

        Assert.Null(await ((ICharacterStore)shared.Resources).GetAsync(7, characterId, default));
        Assert.Equal(otherCharacterId, Assert.Single(shared.Resources.Characters).Id);
        Assert.DoesNotContain(shared.Resources.Assignments, x => x.CharacterId == characterId);
        Assert.Contains(shared.Resources.Assignments, x => x.CharacterId == otherCharacterId);
        Assert.DoesNotContain(items.Store.Entries, x => x.CharacterId == characterId);
        Assert.DoesNotContain(skills.Store.Entries, x => x.CharacterId == characterId);
        Assert.Contains(items.Store.Entries, x => x.Id == otherItem.Result.Entry.Record.Id);
        Assert.Contains(skills.Store.Entries, x => x.Id == otherSkill.Result.Entry.Record.Id);
        Assert.False(shared.Data.Characters.ContainsKey(characterId));
        Assert.True(shared.Data.Characters.ContainsKey(otherCharacterId));
        Assert.Equal(8, shared.Data.Characters[otherCharacterId].BaseValues.Single().Value.GetInt64());
        Assert.Empty(await shared.Files.ReadAsync(new MarkdownPage(7, characterId, MarkdownOwner.Character), default));
        Assert.Equal(otherPage, await shared.Files.ReadAsync(new MarkdownPage(7, otherCharacterId, MarkdownOwner.Character), default));
        Assert.False(shared.Content.Contains(ItemCatalog.CharacterContentsCollection, 7, targetItem.Result.Entry.Record.Id));
        Assert.False(shared.Content.Contains(ItemCatalog.CharacterContentsCollection, 7, ownedItem.Entry.Record.Id));
        Assert.False(shared.Content.Contains(SkillCatalog.CharacterContentsCollection, 7, targetSkill.Result.Entry.Record.Id));
        Assert.True(shared.Content.Contains(ItemCatalog.CharacterContentsCollection, 7, otherItem.Result.Entry.Record.Id));
        Assert.True(shared.Content.Contains(SkillCatalog.CharacterContentsCollection, 7, otherSkill.Result.Entry.Record.Id));
        Assert.NotNull(await items.CatalogStore.GetAsync(7, itemDefinition.Entry.Id, default));
        Assert.NotNull(await skills.CatalogStore.GetAsync(7, skillDefinition.Entry.Id, default));
        Assert.Equal(200, (await items.CatalogStore.GetAsync(7, ownedItem.Entry.Definition.Id, default))!.CreatorUserId!.Value);
        Assert.True(shared.Content.Contains(ItemCatalog.ContentsCollection, 7, itemDefinition.Entry.Id));
        Assert.True(shared.Content.Contains(SkillCatalog.ContentsCollection, 7, skillDefinition.Entry.Id));
        Assert.True(shared.Content.Contains(ItemCatalog.ContentsCollection, 7, ownedItem.Entry.Definition.Id));
        Assert.NotEqual(itemRequest, ownedItem.Entry.Definition.Id);
        Assert.NotEqual(itemRequest, ownedItem.Entry.Record.Id);
        Assert.NotEqual(ownedItem.Entry.Definition.Id, ownedItem.Entry.Record.Id);
    }

    private static CharacterCatalogAddRequest ItemRequest(Guid requestId, Guid definitionId) => new()
    {
        RequestId = requestId, CatalogEntryId = definitionId, Quantity = 1, Attributes = []
    };

    private static CharacterCatalogAddRequest SkillRequest(Guid requestId, Guid definitionId) => new()
    {
        RequestId = requestId, CatalogEntryId = definitionId, Attributes = []
    };
}
