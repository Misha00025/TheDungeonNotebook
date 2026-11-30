using Tdn.Campaigns.Access;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Sheets;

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
        await shared.Content.CreateAsync("characterSheets", 7, characterId,
            new CharacterSheet("target sheet", [])
            {
                CustomVirtualFields = [new VirtualField(Guid.NewGuid(), "local", "Local", "", NumericResultType.Integer, Guid.NewGuid(), new())],
                VirtualFormulaOverrides = [new VirtualFormulaOverride(Guid.NewGuid(), "1")]
            }, default);
        await shared.Content.CreateAsync("characterSheets", 7, otherCharacterId, new CharacterSheet("other sheet", []), default);
        Assert.Single(shared.Content.GetData<CharacterSheet>("characterSheets", 7, characterId).CustomVirtualFields);
        Assert.Single(shared.Content.GetData<CharacterSheet>("characterSheets", 7, characterId).VirtualFormulaOverrides);

        shared.Resources.DeleteCharacterDependents = (campaignId, id) =>
        {
            items.Store.DeleteCharacterOwnedRows(campaignId, id);
            skills.Store.DeleteCharacterOwnedRows(campaignId, id);
        };
        var deletion = new CharacterDeletionService(shared.Sheets, shared.Resources, items.Store, skills.Store, shared.Content);

        await deletion.DeleteAsync(Admin, 7, characterId, 1, default);

        Assert.Null(await shared.Resources.GetCharacterAsync(7, characterId, default));
        Assert.Single(shared.Resources.Characters);
        Assert.DoesNotContain(shared.Resources.Assignments, x => x.CharacterId == characterId);
        Assert.Contains(shared.Resources.Assignments, x => x.CharacterId == otherCharacterId);
        Assert.DoesNotContain(items.Store.Entries, x => x.CharacterId == characterId);
        Assert.DoesNotContain(items.Store.Receipts, x => x.CharacterId == characterId);
        Assert.DoesNotContain(skills.Store.Entries, x => x.CharacterId == characterId);
        Assert.DoesNotContain(skills.Store.Receipts, x => x.CharacterId == characterId);
        Assert.Contains(items.Store.Entries, x => x.Id == otherItem.Result.Entry.Record.Id);
        Assert.Contains(skills.Store.Entries, x => x.Id == otherSkill.Result.Entry.Record.Id);
        Assert.Contains(items.Store.Receipts, x => x.CharacterId == otherCharacterId);
        Assert.Contains(skills.Store.Receipts, x => x.CharacterId == otherCharacterId);
        Assert.False(shared.Content.Contains("characterSheets", 7, characterId));
        Assert.False(shared.Content.Contains(ItemCatalog.CharacterContentsCollection, 7, targetItem.Result.Entry.Record.Id));
        Assert.False(shared.Content.Contains(ItemCatalog.CharacterContentsCollection, 7, ownedItem.Entry.Record.Id));
        Assert.False(shared.Content.Contains(SkillCatalog.CharacterContentsCollection, 7, targetSkill.Result.Entry.Record.Id));
        Assert.True(shared.Content.Contains("characterSheets", 7, otherCharacterId));
        Assert.True(shared.Content.Contains(ItemCatalog.CharacterContentsCollection, 7, otherItem.Result.Entry.Record.Id));
        Assert.True(shared.Content.Contains(SkillCatalog.CharacterContentsCollection, 7, otherSkill.Result.Entry.Record.Id));
        Assert.NotNull(await items.CatalogStore.GetAsync(7, itemDefinition.Entry.Id, default));
        Assert.NotNull(await skills.CatalogStore.GetAsync(7, skillDefinition.Entry.Id, default));
        Assert.Equal(200, (await items.CatalogStore.GetAsync(7, itemRequest, default))!.CreatorUserId!.Value);
        Assert.True(shared.Content.Contains(ItemCatalog.ContentsCollection, 7, itemDefinition.Entry.Id));
        Assert.True(shared.Content.Contains(SkillCatalog.ContentsCollection, 7, skillDefinition.Entry.Id));
        Assert.True(shared.Content.Contains(ItemCatalog.ContentsCollection, 7, itemRequest));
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
