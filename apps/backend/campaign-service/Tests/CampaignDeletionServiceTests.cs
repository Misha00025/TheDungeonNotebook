using Microsoft.Extensions.Options;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Materials;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.WorldContent;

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
        var characterA = Guid.NewGuid();
        var characterB = Guid.NewGuid();
        await fixture.Content.CreateAsync("characterSheets", 7, characterA, new CharacterSheet("A", []), default);
        await fixture.Content.CreateAsync("characterSheets", 8, characterB, new CharacterSheet("B", []), default);
        await fixture.Content.CreateAsync("campaignTemplates", 7, Guid.Empty, new TemplateContent("A", []), default);
        await fixture.Content.CreateAsync("campaignTemplates", 8, Guid.Empty, new TemplateContent("B", []), default);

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
            var materialFiles = new MaterialFiles(Options.Create(new WorldContentOptions { RootPath = root }));
            var store = new FakeCampaignDeletionStore(fixture);
            var cleanup = new FakeCampaignDeletionCleanup(fixture.Content, materialFiles);
            var deletion = new CampaignDeletionApplicationService(fixture.Access, store, cleanup);

            await deletion.DeleteAsync(CampaignAdmin, 7, default);

            Assert.True(store.CommitConfirmed);
            Assert.Null(await fixture.Campaigns.GetAccessSnapshotAsync(7, null, default));
            Assert.NotNull(await fixture.Campaigns.GetAccessSnapshotAsync(8, null, default));
            Assert.False(fixture.Content.Contains("characterSheets", 7, characterA));
            Assert.True(fixture.Content.Contains("characterSheets", 8, characterB));
            Assert.False(fixture.Content.Contains("campaignTemplates", 7, Guid.Empty));
            Assert.True(fixture.Content.Contains("campaignTemplates", 8, Guid.Empty));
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
            fixture.Resources.DeleteCampaign(campaignId);
            fixture.Campaigns.Members.RemoveAll(member => member.CampaignId == campaignId);
            fixture.Campaigns.Campaigns.RemoveAll(campaign => campaign.Id == campaignId);
            CommitConfirmed = true;
            return new CampaignDeletionResult([]);
        }
    }

    private sealed class FakeCampaignDeletionCleanup(
        SheetServiceTests.FakeContentStore content,
        MaterialFiles materialFiles) : ICampaignDeletionCleanup
    {
        public int? CampaignId { get; private set; }
        public HashSet<(int CampaignId, MaterialArea Area)> Settings { get; } =
            [(7, MaterialArea.World), (7, MaterialArea.System), (8, MaterialArea.World), (8, MaterialArea.System)];

        public Task DeleteSettingsAsync(int campaignId, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task DeleteCalendarAsync(int campaignId, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task DeleteJournalDataAsync(IReadOnlyCollection<Guid> recordIds, CancellationToken cancellationToken) => Task.CompletedTask;

        public async Task DeleteRetainedContentAsync(int campaignId, CancellationToken cancellationToken)
        {
            CampaignId = campaignId;
            await content.DeleteCampaignAsync(campaignId, cancellationToken);
        }

        public Task DeleteMaterialSettingsAsync(MaterialArea area, int campaignId, CancellationToken cancellationToken)
        {
            Settings.Remove((campaignId, area));
            return Task.CompletedTask;
        }

        public Task DeleteMaterialContentAsync(int campaignId, CancellationToken cancellationToken) =>
            materialFiles.DeleteCampaignAsync(campaignId, cancellationToken);
    }
}
