using System.Text;
using System.Text.Json;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Operations;
using Tdn.Campaigns.Sheets;
using FieldValueType = Tdn.Campaigns.Sheets.ValueType;

namespace CampaignService.Tests;

public sealed class BestiaryGenerationTests
{
    private static readonly Subject Admin = new(SubjectType.Admin, 9);

    [Fact]
    public async Task GenerationCopiesResolvedCreatureIntoIndependentCharacterAndReplayPreservesEdits()
    {
        var fixture = SheetServiceTests.CreateFixture();
        await fixture.Templates.PutDataAsync(Admin, 7, new TemplateDataChange(
        [
            new BaseDefinition("strength", "Strength", string.Empty, FieldValueType.Integer, Json("8"), []),
            new BaseDefinition("resolve", "Resolve", string.Empty, FieldValueType.Number, Json("1.5"), [])
        ], []), default);

        var creature = await fixture.Creatures.CreateAsync(Admin, 7, new CreatureCreate("Ash Drake", null), default);
        const string markdown = "# Ash Drake\n\nA winged guardian.";
        await fixture.Editing.PutDocumentAsync(Admin, 7, SheetOwner.Creature, creature.Metadata.Id, Encoding.UTF8.GetBytes(markdown), default);
        await fixture.Editing.PatchFieldsAsync(Admin, 7, SheetOwner.Creature, creature.Metadata.Id,
        [
            new FieldChange("strength", Json("15")),
            new FieldChange("resolve", Min: Json("42.25"), Max: Json("42.25"))
        ], default);

        var itemFixture = CharacterCatalogTestFixture<ItemCatalog>.Create(fixture);
        var skillFixture = CharacterCatalogTestFixture<SkillCatalog>.Create(fixture);
        var item = await itemFixture.CreateDefinitionAsync(unit: QuantityUnit.Whole, name: "Ration");
        var skill = await skillFixture.CreateDefinitionAsync(name: "Tracking");
        var readItem = await itemFixture.Catalog.GetAsync(Admin, 7, item.Entry.Id, default);
        var readSkill = await skillFixture.Catalog.GetAsync(Admin, 7, skill.Entry.Id, default);
        Assert.Equal("Ration", readItem.Name);
        Assert.Equal(QuantityUnit.Whole, readItem.QuantityUnit);
        Assert.Equal("Tracking", readSkill.Name);

        var generationStore = new FakeBestiaryGenerationStore(fixture);
        var inventory = new FakeGenerationInventory(fixture, itemFixture, skillFixture, creature.Metadata.Id, item.Entry.Id, skill.Entry.Id);
        var generation = new BestiaryGenerationService(
            fixture.Access,
            fixture.CreatureAccess,
            fixture.Creation,
            new RedisGenerationReceipts(fixture.Operations, fixture.Characters),
            generationStore,
            inventory,
            fixture.Data,
            fixture.Data,
            fixture.Files,
            new FakeCharacterCleanup(fixture.Data, fixture.Content, fixture.Files));
        var requestId = Guid.NewGuid();
        var request = new GenerateCharacter(creature.Metadata.Id, "Drake Companion", Importance.Key);
        var created = await generation.CreateAsync(Admin, 7, request, requestId, default);
        var character = await fixture.Characters.GetAsync(Admin, 7, created.Metadata.Id, default);
        var sheet = await fixture.Reads.GetRawAsync(Admin, 7, created.Metadata.Id, default);
        var characterPage = await fixture.Editing.GetDocumentAsync(Admin, 7, SheetOwner.Character, created.Metadata.Id, default);
        var inventoryEntries = await itemFixture.Service.ListAsync(Admin, 7, created.Metadata.Id, default);
        var skillEntries = await skillFixture.Service.ListAsync(Admin, 7, created.Metadata.Id, default);

        Assert.NotEqual(creature.Metadata.Id, character.Metadata.Id);
        Assert.Equal("Drake Companion", character.Metadata.Name);
        Assert.Equal(Importance.Key, character.Metadata.Importance);
        var fields = sheet.BaseFields.ToDictionary(x => x.Key);
        Assert.True(fields["strength"].IsExplicit);
        Assert.Equal(15, fields["strength"].EffectiveValue.GetInt64());
        Assert.True(fields["resolve"].IsExplicit);
        Assert.Equal(42.25, fields["resolve"].EffectiveValue.GetDouble());
        Assert.Equal(markdown, Encoding.UTF8.GetString(characterPage));
        var generatedItem = Assert.Single(inventoryEntries);
        Assert.NotEqual(Guid.Empty, generatedItem.Record.Id);
        Assert.Equal(item.Entry.Id, generatedItem.Record.CatalogEntryId);
        Assert.Equal(3m, generatedItem.Record.Quantity);
        var generatedSkill = Assert.Single(skillEntries);
        Assert.NotEqual(Guid.Empty, generatedSkill.Record.Id);
        Assert.Equal(skill.Entry.Id, generatedSkill.Record.CatalogEntryId);

        const string editedMarkdown = "# Drake Companion\n\nCharacter-specific notes.";
        await fixture.Editing.PutDocumentAsync(Admin, 7, SheetOwner.Character, created.Metadata.Id, Encoding.UTF8.GetBytes(editedMarkdown), default);
        Assert.Equal(markdown, Encoding.UTF8.GetString(
            await fixture.Editing.GetDocumentAsync(Admin, 7, SheetOwner.Creature, creature.Metadata.Id, default)));
        var replay = await generation.CreateAsync(Admin, 7, request, requestId, default);
        var replayPage = await fixture.Editing.GetDocumentAsync(Admin, 7, SheetOwner.Character, replay.Metadata.Id, default);
        var replayInventory = await itemFixture.Service.ListAsync(Admin, 7, replay.Metadata.Id, default);
        var replaySkills = await skillFixture.Service.ListAsync(Admin, 7, replay.Metadata.Id, default);

        Assert.Equal(created.Metadata.Id, replay.Metadata.Id);
        Assert.Equal(editedMarkdown, Encoding.UTF8.GetString(replayPage));
        var replayItem = Assert.Single(replayInventory);
        Assert.Equal(generatedItem.Record.Id, replayItem.Record.Id);
        Assert.Equal(generatedItem.Record.Quantity, replayItem.Record.Quantity);
        Assert.Equal(generatedSkill.Record.Id, Assert.Single(replaySkills).Record.Id);
        Assert.Single(fixture.Resources.Characters);

        async Task<(Guid CharacterId, Guid ItemId, Guid SkillId)> CreateWithoutRequestIdAsync()
        {
            var generated = await generation.CreateAsync(Admin, 7, request, null, default);
            Assert.NotEqual(created.Metadata.Id, generated.Metadata.Id);

            var saved = await fixture.Characters.GetAsync(Admin, 7, generated.Metadata.Id, default);
            Assert.Equal("Drake Companion", saved.Metadata.Name);
            var values = saved.Data.BaseValues.ToDictionary(x => x.Key);
            Assert.Equal(15, values["strength"].Value.GetInt64());
            Assert.Equal(42.25, values["resolve"].Value.GetDouble());

            var page = await fixture.Editing.GetDocumentAsync(
                Admin, 7, SheetOwner.Character, generated.Metadata.Id, default);
            Assert.Equal(markdown, Encoding.UTF8.GetString(page));

            var generatedItemWithoutRequestId = Assert.Single(
                await itemFixture.Service.ListAsync(Admin, 7, generated.Metadata.Id, default));
            Assert.Equal(item.Entry.Id, generatedItemWithoutRequestId.Record.CatalogEntryId);
            Assert.NotEqual(generatedItem.Record.Id, generatedItemWithoutRequestId.Record.Id);
            var generatedSkillWithoutRequestId = Assert.Single(
                await skillFixture.Service.ListAsync(Admin, 7, generated.Metadata.Id, default));
            Assert.Equal(skill.Entry.Id, generatedSkillWithoutRequestId.Record.CatalogEntryId);
            Assert.NotEqual(generatedSkill.Record.Id, generatedSkillWithoutRequestId.Record.Id);

            return (generated.Metadata.Id, generatedItemWithoutRequestId.Record.Id, generatedSkillWithoutRequestId.Record.Id);
        }

        var firstWithoutRequestId = await CreateWithoutRequestIdAsync();
        var secondWithoutRequestId = await CreateWithoutRequestIdAsync();
        Assert.NotEqual(firstWithoutRequestId.CharacterId, secondWithoutRequestId.CharacterId);
        Assert.NotEqual(firstWithoutRequestId.ItemId, secondWithoutRequestId.ItemId);
        Assert.NotEqual(firstWithoutRequestId.SkillId, secondWithoutRequestId.SkillId);
    }

    private static JsonElement Json(string value)
    {
        using var document = JsonDocument.Parse(value);
        return document.RootElement.Clone();
    }

    private sealed class FakeBestiaryGenerationStore(SheetServiceTests.Fixture fixture) : IBestiaryGenerationStore
    {
        public async Task<CharacterFull> WithGenerationLockAsync(
            int campaignId,
            Guid creatureId,
            Func<CancellationToken, Task<CharacterFull>> operation,
            Func<CancellationToken, Task> ensureLease,
            CancellationToken ct)
        {
            var result = await fixture.Resources.WithCampaignGuardAsync(campaignId,
                token => fixture.Resources.WithCreatureLockAsync(campaignId, creatureId, false, operation, token), ct);
            await ensureLease(ct);
            return result;
        }
    }

    private sealed class FakeGenerationInventory(
        SheetServiceTests.Fixture fixture,
        CharacterCatalogTestFixture<ItemCatalog> items,
        CharacterCatalogTestFixture<SkillCatalog> skills,
        Guid creatureId,
        Guid itemDefinitionId,
        Guid skillDefinitionId) : IGenerationInventory
    {
        public Task<(GenerationChoices Items, GenerationChoices Skills)> ReadChoicesAsync(
            int campaignId, Guid requestedCreatureId, CancellationToken ct)
        {
            var matches = campaignId == 7 && requestedCreatureId == creatureId;
            return Task.FromResult((
                new GenerationChoices(matches ? [new GenerationChoice(itemDefinitionId, 3m, null)] : [], []),
                new GenerationChoices(matches ? [new GenerationChoice(skillDefinitionId, null, null)] : [], [])));
        }

        public Task<GenerationInventoryContent> PrepareAndRegisterAsync(
            Subject? subject,
            int campaignId,
            Guid characterId,
            IReadOnlyList<GenerationSelection> itemSelections,
            IReadOnlyList<GenerationSelection> skillSelections,
            CancellationToken ct)
        {
            CharacterCatalogEntry<TCatalog> Entry<TCatalog>(GenerationSelection selection) where TCatalog : ICatalogType => new()
            {
                Id = Guid.NewGuid(),
                CampaignId = campaignId,
                CharacterId = characterId,
                CatalogEntryId = selection.DefinitionId,
                Quantity = selection.Quantity
            };
            var itemEntries = itemSelections.Select(Entry<ItemCatalog>).ToArray();
            var skillEntries = skillSelections.Select(Entry<SkillCatalog>).ToArray();
            items.Store.Entries.AddRange(itemEntries);
            skills.Store.Entries.AddRange(skillEntries);
            return Task.FromResult(new GenerationInventoryContent([], skillEntries.Select(entry => entry.Id).ToArray()));
        }

        public Task CreateItemLocalContentAsync(int campaignId, Guid entryId, CancellationToken ct) =>
            fixture.Content.CreateAsync(ItemCatalog.CharacterContentsCollection, campaignId, entryId,
                new CharacterCatalogContent([]), ct);

        public Task CreateSkillLocalContentAsync(int campaignId, Guid entryId, CancellationToken ct) =>
            fixture.Content.CreateAsync(SkillCatalog.CharacterContentsCollection, campaignId, entryId,
                new CharacterCatalogContent([]), ct);
    }
}
