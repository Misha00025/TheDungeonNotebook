using System.Text.Json;
using Microsoft.Extensions.Options;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Materials;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.WorldContent;
using FieldValueType = Tdn.Campaigns.Sheets.ValueType;

namespace CampaignService.Tests;

public sealed class CampaignDeletionServiceTests
{
    private static readonly Subject CampaignAdmin = new(SubjectType.User, 100);

    [Fact]
    public async Task CampaignDeletionRemovesOnlyCampaignOwnedData()
    {
        var fixture = SheetServiceTests.CreateFixture();
        fixture.Campaigns.SeedCampaign(8);
        fixture.Campaigns.SeedMember(8, 100, true);
        var characterA = (await fixture.Characters.CreateAsync(CampaignAdmin, 7,
            new CharacterCreate("A", null, null), default)).Metadata.Id;
        var characterB = (await fixture.Characters.CreateAsync(CampaignAdmin, 8,
            new CharacterCreate("B", null, null), default)).Metadata.Id;
        var templateField = new BaseDefinition("value", "Value", "", FieldValueType.Integer,
            JsonSerializer.SerializeToElement(1), []);
        await fixture.Templates.PutDataAsync(CampaignAdmin, 7, new TemplateDataChange([templateField], []), default);
        await fixture.Templates.PutDataAsync(CampaignAdmin, 8, new TemplateDataChange([templateField], []), default);
        await fixture.Editing.PatchFieldsAsync(CampaignAdmin, 7, SheetOwner.Character, characterA,
            [new FieldChange("value", JsonSerializer.SerializeToElement(7))], default);
        await fixture.Editing.PatchFieldsAsync(CampaignAdmin, 8, SheetOwner.Character, characterB,
            [new FieldChange("value", JsonSerializer.SerializeToElement(8))], default);

        var root = Path.Combine(Path.GetTempPath(), "tdn-campaign-deletion-" + Guid.NewGuid().ToString("N"));
        var archiveDirectoryA = Path.Combine(root, "7");
        var liveDirectoryA = Path.Combine(root, "content", "7");
        var liveDirectoryB = Path.Combine(root, "content", "8");
        Directory.CreateDirectory(archiveDirectoryA);
        Directory.CreateDirectory(liveDirectoryA);
        Directory.CreateDirectory(liveDirectoryB);
        var archiveBodyA = Path.Combine(archiveDirectoryA, "material.md");
        var bodyA = Path.Combine(liveDirectoryA, "world-materials", "material.md");
        var bodyB = Path.Combine(liveDirectoryB, "system-materials", "material.md");
        Directory.CreateDirectory(Path.GetDirectoryName(bodyA)!);
        Directory.CreateDirectory(Path.GetDirectoryName(bodyB)!);
        await File.WriteAllTextAsync(archiveBodyA, "Retained archive");
        await File.WriteAllTextAsync(bodyA, "Campaign A");
        await File.WriteAllTextAsync(bodyB, "Campaign B");

        try
        {
            var materialFiles = new MarkdownFiles(Options.Create(new WorldContentOptions { RootPath = root }));
            var store = new FakeCampaignDeletionStore(fixture);
            var cleanup = new FakeCampaignDeletionCleanup(fixture, materialFiles);
            var deletion = new CampaignDeletionApplicationService(fixture.Access, store, cleanup);

            await deletion.DeleteAsync(CampaignAdmin, 7, default);

            Assert.True(store.CommitConfirmed);
            Assert.Null(await fixture.Campaigns.GetAccessSnapshotAsync(7, null, default));
            Assert.NotNull(await fixture.Campaigns.GetAccessSnapshotAsync(8, null, default));
            Assert.False(fixture.Data.Characters.ContainsKey(characterA));
            Assert.True(fixture.Data.Characters.ContainsKey(characterB));
            Assert.Equal(8, fixture.Data.Characters[characterB].BaseValues.Single().Value.GetInt64());
            Assert.False(fixture.Data.Templates.ContainsKey(7));
            Assert.True(fixture.Data.Templates.ContainsKey(8));
            Assert.Equal(1, fixture.Data.Templates[8].BaseFields.Single().Value.GetInt64());
            Assert.False(Directory.Exists(liveDirectoryA));
            Assert.True(File.Exists(archiveBodyA));
            Assert.Equal("Retained archive", await File.ReadAllTextAsync(archiveBodyA));
            Assert.True(File.Exists(bodyB));
            Assert.Equal("Campaign B", await File.ReadAllTextAsync(bodyB));
            Assert.True(cleanup.CampaignId.HasValue);
            Assert.Equal(7, cleanup.CampaignId.Value);
            Assert.DoesNotContain((7, MaterialArea.World), cleanup.Settings);
            Assert.DoesNotContain((7, MaterialArea.System), cleanup.Settings);
            Assert.Contains((8, MaterialArea.World), cleanup.Settings);
            Assert.Contains((8, MaterialArea.System), cleanup.Settings);
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }

    private sealed class FakeCampaignDeletionStore(SheetServiceTests.Fixture fixture) : ICampaignDeletionStore
    {
        public bool CommitConfirmed { get; private set; }

        public async Task<CampaignDeletionResult?> DeleteAsync(
            int campaignId,
            int? callerUserId,
            Func<CampaignAccessSnapshot?, CancellationToken, Task> authorize,
            CancellationToken cancellationToken)
        {
            var snapshot = await fixture.Campaigns.GetAccessSnapshotAsync(campaignId, callerUserId, cancellationToken);
            if (snapshot is null)
                return null;

            await authorize(snapshot, cancellationToken);
            var characterIds = fixture.Resources.Characters.Where(x => x.CampaignId == campaignId).Select(x => x.Id).ToArray();
            var creatureIds = fixture.Resources.Creatures.Where(x => x.CampaignId == campaignId).Select(x => x.Id).ToArray();
            var formulaIds = fixture.Resources.Formulas.Where(x => x.CampaignId == campaignId).Select(x => x.Id).ToArray();
            var viewIds = fixture.Resources.Views.Where(x => x.CampaignId == campaignId).Select(x => x.Id).ToArray();
            fixture.Resources.DeleteCampaign(campaignId);
            fixture.Campaigns.Members.RemoveAll(member => member.CampaignId == campaignId);
            fixture.Campaigns.Campaigns.RemoveAll(campaign => campaign.Id == campaignId);
            CommitConfirmed = true;
            return new CampaignDeletionResult([], characterIds, creatureIds, formulaIds, viewIds);
        }
    }

    private sealed class FakeCampaignDeletionCleanup(
        SheetServiceTests.Fixture fixture,
        MarkdownFiles materialFiles) : ICampaignDeletionCleanup
    {
        public int? CampaignId { get; private set; }
        public HashSet<(int CampaignId, MaterialArea Area)> Settings { get; } =
            [(7, MaterialArea.World), (7, MaterialArea.System), (8, MaterialArea.World), (8, MaterialArea.System)];

        public Task DeleteSettingsAsync(int campaignId, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task DeleteCalendarAsync(int campaignId, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task DeleteJournalDataAsync(IReadOnlyCollection<Guid> recordIds, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task DeleteCharacterDataAsync(IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken) =>
            RemoveIds(fixture.Data.Characters, ids);
        public Task DeleteCreatureDataAsync(IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken) =>
            RemoveIds(fixture.Data.Creatures, ids);
        public Task DeleteFormulaDataAsync(IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken) =>
            RemoveIds(fixture.Data.Formulas, ids);
        public Task DeleteViewDataAsync(IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken) =>
            RemoveIds(fixture.Data.Views, ids);
        public Task DeleteTemplateDataAsync(int campaignId, CancellationToken cancellationToken)
        {
            fixture.Data.Templates.Remove(campaignId);
            return Task.CompletedTask;
        }
        public Task DeleteCharacterSettingsAsync(int campaignId, CancellationToken cancellationToken)
        {
            fixture.Data.CharacterSettings.Remove(campaignId);
            return Task.CompletedTask;
        }
        public Task DeletePresentationSettingsAsync(int campaignId, CancellationToken cancellationToken)
        {
            fixture.Data.Presentation.Remove(campaignId);
            return Task.CompletedTask;
        }

        public async Task DeleteRetainedContentAsync(int campaignId, CancellationToken cancellationToken)
        {
            CampaignId = campaignId;
            await fixture.Content.DeleteCampaignAsync(campaignId, cancellationToken);
        }

        public Task DeleteMaterialSettingsAsync(MaterialArea area, int campaignId, CancellationToken cancellationToken)
        {
            Settings.Remove((campaignId, area));
            return Task.CompletedTask;
        }

        public Task DeleteCampaignContentAsync(int campaignId, CancellationToken cancellationToken) =>
            materialFiles.DeleteCampaignAsync(campaignId, cancellationToken);

        private static Task RemoveIds<T>(Dictionary<Guid, T> values, IReadOnlyCollection<Guid> ids)
        {
            foreach (var id in ids) values.Remove(id);
            return Task.CompletedTask;
        }
    }
}
