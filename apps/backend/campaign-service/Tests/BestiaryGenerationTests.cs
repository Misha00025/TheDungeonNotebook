using System.Text.Json;
using Microsoft.Extensions.Options;
using StackExchange.Redis;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Configuration;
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
        var template = await fixture.Sheets.UpdateTemplateContentAsync(Admin, 7, new TemplateContentUpdateRequest
        {
            ExpectedRevision = 0,
            Description = string.Empty,
            BaseFields =
            [
                new BaseFieldInput
                {
                    Key = "strength",
                    Title = "Strength",
                    Description = string.Empty,
                    ValueType = FieldValueType.Integer,
                    Value = Json("8"),
                    Options = []
                },
                new BaseFieldInput
                {
                    Key = "resolve",
                    Title = "Resolve",
                    Description = string.Empty,
                    ValueType = FieldValueType.Number,
                    Value = Json("1.5"),
                    Options = []
                }
            ]
        }, default);
        var fields = template.Data.BaseFields.ToDictionary(x => x.Key);
        var creatureStore = new FakeBestiaryResourceStore();
        var bestiary = new BestiaryService(creatureStore, fixture.Sheets, fixture.Content, fixture.Operations);
        var creature = (await bestiary.CreateAsync(Admin, 7,
            new BestiaryCreateRequest { RequestId = Guid.NewGuid(), Name = "Ash Drake" }, default)).Result;
        const string markdown = "# Ash Drake\n\nA winged guardian.";
        var creatureContent = await bestiary.PutContentAsync(Admin, 7, creature.Id,
            new CharacterContentRequest { Body = markdown, ExpectedRevision = 1 }, default);
        var fixedField = await bestiary.SetFieldAsync(Admin, 7, creature.Id, fields["strength"].Id,
            new BestiaryFieldRequest { ExpectedRevision = creatureContent.ContentRevision, Value = Json("15") }, default);
        await bestiary.SetFieldAsync(Admin, 7, creature.Id, fields["resolve"].Id,
            new BestiaryFieldRequest
            {
                ExpectedRevision = fixedField.ContentRevision,
                Range = new BaseRangeInput(Json("42.25"), Json("42.25"))
            }, default);

        var itemFixture = CharacterCatalogTestFixture<ItemCatalog>.Create(fixture);
        var skillFixture = CharacterCatalogTestFixture<SkillCatalog>.Create(fixture);
        var item = await itemFixture.CreateDefinitionAsync(unit: QuantityUnit.Whole, name: "Ration");
        var skill = await skillFixture.CreateDefinitionAsync(name: "Tracking");
        var source = new BestiaryGenerationSource(
            creatureStore.Creatures.Single(x => x.Id == creature.Id),
            [
                new BestiaryCatalogChoice<ItemCatalog>
                {
                    Id = Guid.NewGuid(), CampaignId = 7, CreatureId = creature.Id,
                    CatalogEntryId = item.Entry.Id, Quantity = 3m
                }
            ],
            [
                new BestiaryCatalogChoice<SkillCatalog>
                {
                    Id = Guid.NewGuid(), CampaignId = 7, CreatureId = creature.Id,
                    CatalogEntryId = skill.Entry.Id
                }
            ]);
        var generationStore = new FakeBestiaryGenerationStore(source, (metadata, items, skills) =>
        {
            fixture.Resources.Characters.Add(metadata);
            itemFixture.Store.Entries.AddRange(items);
            skillFixture.Store.Entries.AddRange(skills);
        });
        var itemGroups = new BestiaryGroupService<ItemCatalog>(bestiary, itemFixture.Catalog, fixture.Content, new EmptyBestiaryCatalogStore<ItemCatalog>());
        var skillGroups = new BestiaryGroupService<SkillCatalog>(bestiary, skillFixture.Catalog, fixture.Content, new EmptyBestiaryCatalogStore<SkillCatalog>());
        var redis = new CharacterCreationExecutorTests.MemoryRedis();
        var executor = new CharacterCreationExecutor(
            new Lazy<IConnectionMultiplexer>(() => redis.Multiplexer),
            Options.Create(new CharacterCreationOptions
            {
                ConnectionString = "unused",
                KeyPrefix = "test:",
                Retention = TimeSpan.FromMinutes(5)
            }),
            fixture.Sheets);
        var generation = new BestiaryGenerationService(
            fixture.Sheets,
            executor,
            generationStore,
            itemGroups,
            skillGroups,
            itemFixture.Catalog,
            skillFixture.Catalog,
            itemFixture.Service,
            skillFixture.Service);
        var request = new BestiaryCommandRequest
        {
            Command = "CreateCharacterFromCreature",
            CreatureId = creature.Id,
            RequestId = Guid.NewGuid(),
            Name = "Drake Companion",
            Importance = Importance.Key
        };

        var created = await generation.CreateAsync(Admin, 7, request, default);
        var character = await fixture.Sheets.GetCharacterAsync(Admin, 7, created.Id, default);
        var sheet = await fixture.Sheets.GetCharacterSheetAsync(Admin, 7, created.Id, default);
        var content = await fixture.Sheets.GetCharacterContentAsync(Admin, 7, created.Id, default);
        var inventory = await itemFixture.Service.ListAsync(Admin, 7, created.Id, default);
        var skills = await skillFixture.Service.ListAsync(Admin, 7, created.Id, default);

        Assert.NotEqual(creature.Id, character.Id);
        Assert.Equal("Drake Companion", character.Name);
        Assert.Equal(Importance.Key, character.Importance);
        var strength = sheet.BaseFields.Single(x => x.Id == fields["strength"].Id);
        var resolve = sheet.BaseFields.Single(x => x.Id == fields["resolve"].Id);
        Assert.True(strength.IsExplicit);
        Assert.Equal(15, strength.EffectiveValue.GetInt64());
        Assert.True(resolve.IsExplicit);
        Assert.Equal(42.25, resolve.EffectiveValue.GetDouble());
        Assert.Equal(markdown, content.Body);
        var generatedItem = Assert.Single(inventory);
        Assert.Equal(item.Entry.Id, generatedItem.Record.CatalogEntryId);
        Assert.Equal(3m, generatedItem.Record.Quantity);
        var generatedSkill = Assert.Single(skills);
        Assert.Equal(skill.Entry.Id, generatedSkill.Record.CatalogEntryId);

        const string editedMarkdown = "# Drake Companion\n\nCharacter-specific notes.";
        await fixture.Sheets.UpdateCharacterContentAsync(Admin, 7, created.Id,
            new CharacterContentRequest { Body = editedMarkdown, ExpectedRevision = content.ContentRevision }, default);
        var replay = await generation.CreateAsync(Admin, 7, request, default);
        var replayContent = await fixture.Sheets.GetCharacterContentAsync(Admin, 7, replay.Id, default);
        var replayInventory = await itemFixture.Service.ListAsync(Admin, 7, replay.Id, default);
        var replaySkills = await skillFixture.Service.ListAsync(Admin, 7, replay.Id, default);

        Assert.Equal(created.Id, replay.Id);
        Assert.Equal(editedMarkdown, replayContent.Body);
        var replayItem = Assert.Single(replayInventory);
        Assert.Equal(generatedItem.Record.Id, replayItem.Record.Id);
        Assert.Equal(generatedItem.Record.Quantity, replayItem.Record.Quantity);
        Assert.Equal(generatedSkill.Record.Id, Assert.Single(replaySkills).Record.Id);
    }

    private static JsonElement Json(string value)
    {
        using var document = JsonDocument.Parse(value);
        return document.RootElement.Clone();
    }

    private sealed class FakeBestiaryResourceStore : IBestiaryResourceStore
    {
        public List<BestiaryCreature> Creatures { get; } = [];

        public Task<IReadOnlyList<BestiaryCreature>> ListCreaturesAsync(int campaignId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<BestiaryCreature>>(Creatures.Where(x => x.CampaignId == campaignId).OrderBy(x => x.Name).ToArray());

        public Task<BestiaryCreature?> GetCreatureAsync(int campaignId, Guid id, CancellationToken ct) =>
            Task.FromResult(Creatures.SingleOrDefault(x => x.CampaignId == campaignId && x.Id == id));

        public Task<BestiaryCreature> CreateCreatureAsync(BestiaryCreature creature, CancellationToken ct)
        {
            Creatures.Add(creature);
            return Task.FromResult(creature);
        }

        public Task<bool> RenameCreatureAsync(int campaignId, Guid id, string name, long revision, CancellationToken ct) =>
            Task.FromResult(false);

        public async Task<bool> DeleteCreatureAsync(int campaignId, Guid id, long revision, Func<Task> cleanup, CancellationToken ct)
        {
            var creature = Creatures.SingleOrDefault(x => x.CampaignId == campaignId && x.Id == id && x.MetadataRevision == revision);
            if (creature is null) return false;
            await cleanup();
            Creatures.Remove(creature);
            return true;
        }
    }

    private sealed class FakeBestiaryGenerationStore(BestiaryGenerationSource source, Action<
        CharacterMetadata,
        IReadOnlyList<CharacterCatalogEntry<ItemCatalog>>,
        IReadOnlyList<CharacterCatalogEntry<SkillCatalog>>> publish) : IBestiaryGenerationStore
    {
        public Task<CharacterMetadataDto> ExecuteAsync(int campaignId, Guid creatureId,
            Func<IBestiaryGenerationSession, Task<CharacterMetadataDto>> action, CancellationToken ct) =>
            action(new Session(source, publish));

        private sealed class Session(
            BestiaryGenerationSource source,
            Action<CharacterMetadata, IReadOnlyList<CharacterCatalogEntry<ItemCatalog>>, IReadOnlyList<CharacterCatalogEntry<SkillCatalog>>> publish) : IBestiaryGenerationSession
        {
            public Task<BestiaryGenerationSource> ReadSourceAsync(CancellationToken ct) => Task.FromResult(source);

            public Task LockDefinitionsAsync(IReadOnlyCollection<Guid> itemIds, IReadOnlyCollection<Guid> skillIds, CancellationToken ct) =>
                Task.CompletedTask;

            public async Task<CharacterMetadata> PublishAsync(CharacterMetadata metadata,
                IReadOnlyList<CharacterCatalogEntry<ItemCatalog>> items,
                IReadOnlyList<CharacterCatalogEntry<SkillCatalog>> skills,
                Func<CancellationToken, Task> ensureLeaseAsync,
                CancellationToken ct)
            {
                await ensureLeaseAsync(ct);
                publish(metadata, items, skills);
                return metadata;
            }
        }
    }

    private sealed class EmptyBestiaryCatalogStore<TCatalog> : IBestiaryCatalogStore<TCatalog> where TCatalog : ICatalogType
    {
        public Task<IReadOnlyList<BestiaryCatalogChoice<TCatalog>>> ListAsync(int campaignId, Guid creatureId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<BestiaryCatalogChoice<TCatalog>>>([]);

        public Task<BestiaryCatalogChoice<TCatalog>?> GetAsync(int campaignId, Guid creatureId, Guid id, CancellationToken ct) =>
            Task.FromResult<BestiaryCatalogChoice<TCatalog>?>(null);

        public Task<BestiaryCatalogChoice<TCatalog>> CreateAsync(BestiaryCatalogChoice<TCatalog> choice, CancellationToken ct) =>
            throw new NotSupportedException();

        public Task<bool> UpdateQuantityAsync(int campaignId, Guid creatureId, Guid id, decimal? quantity, long revision, CancellationToken ct) =>
            throw new NotSupportedException();

        public Task<bool> UpdateChanceAsync(int campaignId, Guid creatureId, Guid id, double? chance, long revision, CancellationToken ct) =>
            throw new NotSupportedException();

        public Task<bool> DeleteAsync(int campaignId, Guid creatureId, Guid id, long revision, CancellationToken ct) =>
            throw new NotSupportedException();

        public Task DeleteByDefinitionAsync(int campaignId, Guid definitionId, CancellationToken ct) =>
            throw new NotSupportedException();

        public Task<TResult> WithLocksAsync<TResult>(int campaignId, Guid definitionId, Guid creatureId, Func<Task<TResult>> action, CancellationToken ct) =>
            action();

        public Task<TResult> WithLocksAsync<TResult>(int campaignId, IReadOnlyCollection<Guid> definitionIds, Guid creatureId, Func<Task<TResult>> action, CancellationToken ct) =>
            action();
    }
}
