using Microsoft.Extensions.Options;
using System.Security.Cryptography;
using System.Text;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.WorldContent;

namespace CampaignService.Tests;

public sealed class WorldMaterialServiceTests
{
    [Fact]
    public async Task MemberSearchReturnsPublishedTitleMatchWithoutMatchingTagAndHidesUnpublishedMatch()
    {
        var campaignFixture = SheetServiceTests.CreateFixture();
        var store = new FakeWorldMaterialStore();
        var service = new WorldMaterialService(
            new Tdn.Campaigns.Campaigns.CampaignService(campaignFixture.Campaigns),
            store,
            Options.Create(new WorldContentOptions { RootPath = Path.GetTempPath() }));
        var publishedId = Guid.NewGuid();
        var unpublishedId = Guid.NewGuid();

        await store.CreateAsync(new WorldMaterial
        {
            Id = publishedId,
            CampaignId = 7,
            Kind = "locations",
            Title = "Серебряная башня",
            Description = "На берегу реки.",
            Tags = System.Text.Json.JsonSerializer.Serialize(new[] { "архив" }),
            IsPublished = true
        }, default);
        await store.CreateAsync(new WorldMaterial
        {
            Id = unpublishedId,
            CampaignId = 7,
            Kind = "locations",
            Title = "Серебряная долина",
            Description = "Скрытый материал.",
            Tags = System.Text.Json.JsonSerializer.Serialize(new[] { "архив" }),
            IsPublished = false
        }, default);

        var results = await service.ListAsync(new Subject(SubjectType.User, 200), 7, "locations", " СЕРЕБРЯН ", default);

        var result = Assert.Single(results);
        Assert.Equal(publishedId, result.Id);
        Assert.Equal("Серебряная башня", result.Title);
        Assert.Equal(new[] { "архив" }, result.Tags);
        Assert.True(result.IsPublished);
    }

    [Fact]
    public async Task CampaignMasterPublishesPrivateLocationForMemberWithExactMarkdownBody()
    {
        var campaignFixture = SheetServiceTests.CreateFixture();
        var store = new FakeWorldMaterialStore();
        var root = Path.Combine(Path.GetTempPath(), "tdn-world-material-tests-" + Guid.NewGuid().ToString("N"));
        var service = new WorldMaterialService(
            new Tdn.Campaigns.Campaigns.CampaignService(campaignFixture.Campaigns),
            store,
            Options.Create(new WorldContentOptions { RootPath = root }));
        var master = new Subject(SubjectType.User, 100);
        var member = new Subject(SubjectType.User, 200);
        var id = Guid.NewGuid();
        const string body = "# The Ashen Keep\n\n## Outer Wall\n\nA black stone curtain.\n\n### Gatehouse\n\nThe portcullis is sealed.";

        try
        {
            var created = await service.CreateAsync(master, 7, "locations", new WorldMaterialCreateRequest
            {
                RequestId = id,
                Title = "The Ashen Keep",
                Description = "A fortress above the pass.",
                Tags = ["fortress"],
                Body = body
            }, default);

            Assert.Equal(id, created.Material.Id);
            Assert.False(created.Material.IsPublished);
            Assert.Equal(body, await File.ReadAllTextAsync(Path.Combine(root, "7", id.ToString("N") + ".md")));
            Assert.Empty(await service.ListAsync(member, 7, "locations", null, default));
            Assert.Equal(404, (await Assert.ThrowsAsync<DomainException>(() => service.GetAsync(member, 7, "locations", id, default))).StatusCode);

            var published = await service.UpdateAsync(master, 7, "locations", id, new WorldMaterialUpdateRequest
            {
                Title = "The Ashen Keep",
                Description = "A fortress above the pass.",
                Tags = ["fortress"],
                IsPublished = true,
                ExpectedRevision = 1
            }, default);

            Assert.True(published.IsPublished);
            var visible = await service.GetAsync(member, 7, "locations", id, default);
            Assert.Equal("The Ashen Keep", visible.Title);
            Assert.Equal("A fortress above the pass.", visible.Description);
            Assert.Equal(new[] { "fortress" }, visible.Tags);
            Assert.True(visible.IsPublished);
            Assert.Equal(body, (await service.GetBodyAsync(member, 7, "locations", id, default)).Body);
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, true);
        }
    }

    [Fact]
    public async Task CampaignMasterPublishesPrivateSystemRuleForMemberWithExactMarkdownBody()
    {
        var campaignFixture = SheetServiceTests.CreateFixture();
        var store = new FakeWorldMaterialStore();
        var root = Path.Combine(Path.GetTempPath(), "tdn-world-material-tests-" + Guid.NewGuid().ToString("N"));
        var service = new WorldMaterialService(
            new Tdn.Campaigns.Campaigns.CampaignService(campaignFixture.Campaigns),
            store,
            Options.Create(new WorldContentOptions { RootPath = root }));
        var master = new Subject(SubjectType.User, 100);
        var member = new Subject(SubjectType.User, 200);
        var id = Guid.NewGuid();
        const string body = "# Emberfall Rules\n\n## Momentum\n\nA hero gains momentum after a risky success.";
        const string secret = "# GM notes\n\nThe rule's origin is concealed.";

        try
        {
            var created = await service.CreateAsync(master, 7, "system", "rules", new WorldMaterialCreateRequest
            {
                RequestId = id,
                Title = "Emberfall Rules",
                Description = "Rules for momentum.",
                Tags = ["combat"],
                Body = body
            }, default);

            Assert.Equal(id, created.Material.Id);
            Assert.False(created.Material.IsPublished);
            Assert.Equal(body, await File.ReadAllTextAsync(Path.Combine(root, "7", id.ToString("N") + ".md")));
            Assert.Empty(await service.ListAsync(member, 7, "system", "rules", null, default));
            Assert.Equal(404, (await Assert.ThrowsAsync<DomainException>(() =>
                service.GetAsync(member, 7, "system", "rules", id, default))).StatusCode);
            Assert.Empty(await service.ListAsync(member, 7, "world", "locations", null, default));
            Assert.Equal(404, (await Assert.ThrowsAsync<DomainException>(() =>
                service.GetAsync(member, 7, "world", "locations", id, default))).StatusCode);

            await service.UpdateSecretAsync(master, 7, "system", "rules", id, new WorldMaterialSecretUpdateRequest
            {
                Body = secret,
                ExpectedVersion = null
            }, default);

            var published = await service.UpdateAsync(master, 7, "system", "rules", id, new WorldMaterialUpdateRequest
            {
                Title = "Emberfall Rules",
                Description = "Rules for momentum.",
                Tags = ["combat"],
                IsPublished = true,
                ExpectedRevision = 1
            }, default);

            Assert.True(published.IsPublished);
            Assert.Equal(2L, published.MetadataRevision);
            var visible = await service.GetAsync(member, 7, "system", "rules", id, default);
            Assert.Equal("Emberfall Rules", visible.Title);
            Assert.True(visible.IsPublished);
            Assert.Equal(body, (await service.GetBodyAsync(member, 7, "system", "rules", id, default)).Body);
            Assert.Equal(403, (await Assert.ThrowsAsync<DomainException>(() =>
                service.GetSecretAsync(member, 7, "system", "rules", id, default))).StatusCode);
            Assert.Equal(403, (await Assert.ThrowsAsync<DomainException>(() =>
                service.UpdateBodyAsync(member, 7, "system", "rules", id, new WorldMaterialBodyUpdateRequest
                {
                    Body = "member replacement",
                    ExpectedVersion = created.BodyVersion
                }, default))).StatusCode);
            Assert.Empty(await service.ListAsync(member, 7, "world", "locations", null, default));
            Assert.Equal(404, (await Assert.ThrowsAsync<DomainException>(() =>
                service.GetAsync(member, 7, "world", "locations", id, default))).StatusCode);
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, true);
        }
    }

    [Fact]
    public async Task CampaignMasterManagesSecretWithoutChangingPublishedMaterialVisibleToMember()
    {
        var campaignFixture = SheetServiceTests.CreateFixture();
        var store = new FakeWorldMaterialStore();
        var root = Path.Combine(Path.GetTempPath(), "tdn-world-material-tests-" + Guid.NewGuid().ToString("N"));
        var service = new WorldMaterialService(
            new Tdn.Campaigns.Campaigns.CampaignService(campaignFixture.Campaigns),
            store,
            Options.Create(new WorldContentOptions { RootPath = root }));
        var master = new Subject(SubjectType.User, 100);
        var member = new Subject(SubjectType.User, 200);
        var id = Guid.NewGuid();
        const string body = "# Public location\n\nThe old stone bridge.";
        const string secret = "# GM notes\n\nA hidden passage lies below.";
        const string updatedSecret = "# GM notes\n\nThe passage is guarded.";
        var bodyPath = Path.Combine(root, "7", id.ToString("N") + ".md");
        var secretPath = Path.Combine(root, "7", id.ToString("N") + ".gm.md");

        try
        {
            await service.CreateAsync(master, 7, "locations", new WorldMaterialCreateRequest
            {
                RequestId = id,
                Title = "Old Bridge",
                Description = "A crossing over the river.",
                Tags = ["bridge"],
                Body = body
            }, default);
            await service.UpdateAsync(master, 7, "locations", id, new WorldMaterialUpdateRequest
            {
                Title = "Old Bridge",
                Description = "A crossing over the river.",
                Tags = ["bridge"],
                IsPublished = true,
                ExpectedRevision = 1
            }, default);

            var absent = await service.GetSecretAsync(master, 7, "locations", id, default);
            Assert.Null(absent.Body);
            Assert.Null(absent.BodyVersion);
            Assert.False(File.Exists(secretPath));

            var createdSecret = await service.UpdateSecretAsync(master, 7, "locations", id, new WorldMaterialSecretUpdateRequest
            {
                Body = secret,
                ExpectedVersion = null
            }, default);
            var secretVersion = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(secret))).ToLowerInvariant();
            Assert.Equal(secret, createdSecret.Body);
            Assert.Equal(secretVersion, createdSecret.BodyVersion);
            Assert.Equal(secret, await File.ReadAllTextAsync(secretPath));
            var readSecret = await service.GetSecretAsync(master, 7, "locations", id, default);
            Assert.Equal(secret, readSecret.Body);
            Assert.Equal(secretVersion, readSecret.BodyVersion);

            var updated = await service.UpdateSecretAsync(master, 7, "locations", id, new WorldMaterialSecretUpdateRequest
            {
                Body = updatedSecret,
                ExpectedVersion = secretVersion
            }, default);
            var updatedVersion = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(updatedSecret))).ToLowerInvariant();
            Assert.Equal(updatedSecret, updated.Body);
            Assert.Equal(updatedVersion, updated.BodyVersion);
            var conflict = await Assert.ThrowsAsync<DomainException>(() => service.UpdateSecretAsync(master, 7, "locations", id, new WorldMaterialSecretUpdateRequest
            {
                Body = "stale replacement",
                ExpectedVersion = secretVersion
            }, default));
            Assert.Equal(409, conflict.StatusCode);
            Assert.Equal(updatedSecret, (await service.GetSecretAsync(master, 7, "locations", id, default)).Body);

            Assert.Equal(body, (await service.GetBodyAsync(member, 7, "locations", id, default)).Body);
            Assert.Equal("Old Bridge", (await service.GetAsync(member, 7, "locations", id, default)).Title);
            Assert.Equal(403, (await Assert.ThrowsAsync<DomainException>(() => service.GetSecretAsync(member, 7, "locations", id, default))).StatusCode);
            Assert.Equal(403, (await Assert.ThrowsAsync<DomainException>(() => service.UpdateSecretAsync(member, 7, "locations", id, new WorldMaterialSecretUpdateRequest
            {
                Body = "member replacement",
                ExpectedVersion = updatedVersion
            }, default))).StatusCode);
            Assert.Equal(403, (await Assert.ThrowsAsync<DomainException>(() => service.DeleteSecretAsync(member, 7, "locations", id, updatedVersion, default))).StatusCode);
            Assert.Equal(updatedSecret, (await service.GetSecretAsync(master, 7, "locations", id, default)).Body);

            await service.DeleteSecretAsync(master, 7, "locations", id, updatedVersion, default);
            Assert.False(File.Exists(secretPath));
            Assert.Equal(body, await File.ReadAllTextAsync(bodyPath));
            Assert.Equal(body, (await service.GetBodyAsync(member, 7, "locations", id, default)).Body);
            Assert.Equal("Old Bridge", (await service.GetAsync(member, 7, "locations", id, default)).Title);
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, true);
        }
    }

    private sealed class FakeWorldMaterialStore : IWorldMaterialStore
    {
        private readonly Dictionary<(int CampaignId, string Scope, string Kind, Guid Id), WorldMaterial> materials = [];

        public Task<IReadOnlyList<WorldMaterial>> ListAsync(int campaignId, string kind, CancellationToken ct) =>
            ListAsync(campaignId, "world", kind, ct);

        public Task<IReadOnlyList<WorldMaterial>> ListAsync(int campaignId, string scope, string kind, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<WorldMaterial>>(materials.Values
                .Where(x => x.CampaignId == campaignId && x.Scope == scope && x.Kind == kind)
                .ToArray());

        public Task<WorldMaterial?> GetAsync(int campaignId, string kind, Guid id, CancellationToken ct) =>
            GetAsync(campaignId, "world", kind, id, ct);

        public Task<WorldMaterial?> GetAsync(int campaignId, string scope, string kind, Guid id, CancellationToken ct) =>
            Task.FromResult(materials.TryGetValue((campaignId, scope, kind, id), out var material) ? material : null);

        public Task<WorldMaterial> CreateAsync(WorldMaterial material, CancellationToken ct)
        {
            materials.Add((material.CampaignId, material.Scope, material.Kind, material.Id), material);
            return Task.FromResult(material);
        }

        public Task<bool> UpdateAsync(int campaignId, string kind, Guid id, string title, string description, string tags, bool isPublished, long expectedRevision, CancellationToken ct)
            => UpdateAsync(campaignId, "world", kind, id, title, description, tags, isPublished, expectedRevision, ct);

        public Task<bool> UpdateAsync(int campaignId, string scope, string kind, Guid id, string title, string description, string tags, bool isPublished, long expectedRevision, CancellationToken ct)
        {
            if (!materials.TryGetValue((campaignId, scope, kind, id), out var material) || material.MetadataRevision != expectedRevision)
                return Task.FromResult(false);
            material.Title = title;
            material.Description = description;
            material.Tags = tags;
            material.IsPublished = isPublished;
            material.MetadataRevision++;
            return Task.FromResult(true);
        }

        public Task<bool> DeleteAsync(int campaignId, string kind, Guid id, long expectedRevision, CancellationToken ct)
            => DeleteAsync(campaignId, "world", kind, id, expectedRevision, ct);

        public Task<bool> DeleteAsync(int campaignId, string scope, string kind, Guid id, long expectedRevision, CancellationToken ct)
        {
            var key = (campaignId, scope, kind, id);
            if (!materials.TryGetValue(key, out var material) || material.MetadataRevision != expectedRevision)
                return Task.FromResult(false);
            return Task.FromResult(materials.Remove(key));
        }
    }
}
