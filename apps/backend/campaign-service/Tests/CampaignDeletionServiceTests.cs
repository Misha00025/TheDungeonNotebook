using Microsoft.Extensions.Options;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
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
        var campaignDirectoryA = Path.Combine(root, "7");
        var campaignDirectoryB = Path.Combine(root, "8");
        Directory.CreateDirectory(campaignDirectoryA);
        Directory.CreateDirectory(campaignDirectoryB);
        var bodyA = Path.Combine(campaignDirectoryA, "material.md");
        var bodyB = Path.Combine(campaignDirectoryB, "material.md");
        await File.WriteAllTextAsync(bodyA, "Campaign A");
        await File.WriteAllTextAsync(bodyB, "Campaign B");

        try
        {
            var campaignService = new Tdn.Campaigns.Campaigns.CampaignService(fixture.Campaigns);
            var worldMaterials = new WorldMaterialService(campaignService, new UnusedWorldMaterialStore(),
                Options.Create(new WorldContentOptions { RootPath = root }));
            var deletion = new CampaignDeletionService(campaignService, fixture.Campaigns, fixture.Content, worldMaterials);

            await deletion.DeleteAsync(CampaignAdmin, 7, 1, default);

            Assert.Null(await fixture.Campaigns.GetCampaignAsync(7, default));
            Assert.NotNull(await fixture.Campaigns.GetCampaignAsync(8, default));
            Assert.False(fixture.Content.Contains("characterSheets", 7, characterA));
            Assert.True(fixture.Content.Contains("characterSheets", 8, characterB));
            Assert.False(fixture.Content.Contains("campaignTemplates", 7, Guid.Empty));
            Assert.True(fixture.Content.Contains("campaignTemplates", 8, Guid.Empty));
            Assert.False(Directory.Exists(campaignDirectoryA));
            Assert.True(File.Exists(bodyB));
            Assert.Equal("Campaign B", await File.ReadAllTextAsync(bodyB));
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }

    private sealed class UnusedWorldMaterialStore : IWorldMaterialStore
    {
        public Task<IReadOnlyList<WorldMaterial>> ListAsync(int campaignId, string kind, string? tag, CancellationToken ct) => throw new NotSupportedException();
        public Task<WorldMaterial?> GetAsync(int campaignId, string kind, Guid id, CancellationToken ct) => throw new NotSupportedException();
        public Task<WorldMaterial> CreateAsync(WorldMaterial material, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> UpdateAsync(int campaignId, string kind, Guid id, string title, string description, string tags, bool isPublished, long expectedRevision, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> DeleteAsync(int campaignId, string kind, Guid id, long expectedRevision, CancellationToken ct) => throw new NotSupportedException();
    }
}
