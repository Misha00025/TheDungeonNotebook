using System.Text.Json;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Sheets;

namespace CampaignService.Tests;

public sealed class BestiaryAuthoringTests
{
    [Fact]
    public async Task AdminCreatesCreatureAndReadsMarkdownAndExplicitFieldAfterStaleMarkdownWrite()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var template = await fixture.Sheets.UpdateTemplateContentAsync(
            new Subject(SubjectType.Admin, 9),
            7,
            new TemplateContentUpdateRequest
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
                        ValueType = Tdn.Campaigns.Sheets.ValueType.Integer,
                        Value = JsonDocument.Parse("8").RootElement.Clone(),
                        Options = []
                    }
                ]
            },
            default);
        var fieldId = Assert.Single(template.Data.BaseFields).Id;
        var service = new BestiaryService(new FakeBestiaryResourceStore(), fixture.Sheets, fixture.Content, fixture.Operations);
        var created = await service.CreateAsync(
            new Subject(SubjectType.Admin, 9),
            7,
            new BestiaryCreateRequest { RequestId = Guid.NewGuid(), Name = "Cave Troll" },
            default);

        const string markdown = "# Cave Troll\n\nA stone-skinned guardian.";
        var savedContent = await service.PutContentAsync(
            new Subject(SubjectType.Admin, 9),
            7,
            created.Result.Id,
            new CharacterContentRequest { Body = markdown, ExpectedRevision = 1 },
            default);
        var savedSheet = await service.SetFieldAsync(
            new Subject(SubjectType.Admin, 9),
            7,
            created.Result.Id,
            fieldId,
            new BestiaryFieldRequest
            {
                ExpectedRevision = savedContent.ContentRevision,
                Value = JsonDocument.Parse("17").RootElement.Clone()
            },
            default);

        var readContent = await service.GetContentAsync(new Subject(SubjectType.Admin, 9), 7, created.Result.Id, default);
        var readSheet = await service.GetSheetAsync(new Subject(SubjectType.Admin, 9), 7, created.Result.Id, default);
        Assert.Equal(markdown, readContent.Body);
        var readField = Assert.Single(readSheet.BaseFields);
        Assert.Equal(fieldId, readField.Id);
        Assert.Equal(17, readField.EffectiveValue.GetInt64());
        Assert.True(readField.IsExplicit);
        Assert.Equal(savedSheet.ContentRevision, readSheet.ContentRevision);

        var stale = await Assert.ThrowsAsync<DomainException>(() => service.PutContentAsync(
            new Subject(SubjectType.Admin, 9),
            7,
            created.Result.Id,
            new CharacterContentRequest { Body = "# Stale", ExpectedRevision = savedContent.ContentRevision },
            default));
        Assert.Equal(409, stale.StatusCode);
        Assert.Equal("content_revision_conflict", stale.Code);
        Assert.Equal(markdown, (await service.GetContentAsync(new Subject(SubjectType.Admin, 9), 7, created.Result.Id, default)).Body);
    }

    private sealed class FakeBestiaryResourceStore : IBestiaryResourceStore
    {
        private readonly List<BestiaryCreature> creatures = [];

        public Task<IReadOnlyList<BestiaryCreature>> ListCreaturesAsync(int campaignId, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<BestiaryCreature>>(creatures.Where(x => x.CampaignId == campaignId).OrderBy(x => x.Name).ToArray());

        public Task<BestiaryCreature?> GetCreatureAsync(int campaignId, Guid id, CancellationToken cancellationToken) =>
            Task.FromResult(creatures.SingleOrDefault(x => x.CampaignId == campaignId && x.Id == id));

        public Task<BestiaryCreature> CreateCreatureAsync(BestiaryCreature creature, CancellationToken cancellationToken)
        {
            if (creatures.Any(x => x.Id == creature.Id)) throw new DuplicateResourceException();
            creatures.Add(creature);
            return Task.FromResult(creature);
        }

        public Task<bool> RenameCreatureAsync(int campaignId, Guid id, string name, long expectedRevision, CancellationToken cancellationToken)
        {
            var creature = creatures.SingleOrDefault(x => x.CampaignId == campaignId && x.Id == id && x.MetadataRevision == expectedRevision);
            if (creature is null) return Task.FromResult(false);
            creature.Name = name;
            creature.MetadataRevision++;
            return Task.FromResult(true);
        }

        public async Task<bool> DeleteCreatureAsync(int campaignId, Guid id, long expectedRevision, Func<Task> cleanup, CancellationToken cancellationToken)
        {
            var creature = creatures.SingleOrDefault(x => x.CampaignId == campaignId && x.Id == id && x.MetadataRevision == expectedRevision);
            if (creature is null) return false;
            await cleanup();
            creatures.Remove(creature);
            return true;
        }
    }
}
