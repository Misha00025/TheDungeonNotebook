using Microsoft.Extensions.Options;
using System.Security.Cryptography;
using System.Text;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Materials;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.WorldContent;
using LegacyWorldMaterial = Tdn.Campaigns.WorldContent.WorldMaterial;
using NewWorldMaterial = Tdn.Campaigns.Materials.WorldMaterial;

namespace CampaignService.Tests;

public sealed class WorldMaterialServiceTests
{
    [Fact]
    public async Task MemberSearchReturnsPublishedTitleMatchWithoutMatchingTagAndHidesUnpublishedMatch()
    {
        var campaignFixture = SheetServiceTests.CreateFixture();
        var store = new FakeMaterialStore();
        var root = Path.Combine(Path.GetTempPath(), "tdn-material-search-" + Guid.NewGuid().ToString("N"));
        var service = new MaterialApplicationService(
            campaignFixture.Access,
            store,
            new EmptyMaterialSettingsStore(),
            new MaterialFiles(Options.Create(new WorldContentOptions { RootPath = root })));
        var visible = Material.Create(MaterialArea.World, Guid.NewGuid(), 7, "Серебряная башня", "На берегу реки.", null, ["архив"]);
        visible.Change(visible.Title, visible.Description, visible.TypeKey, visible.Tags, true);
        store.Add(visible);
        store.Add(Material.Create(MaterialArea.World, Guid.NewGuid(), 7, "Серебряная долина", "Скрытый материал.", null, ["архив"]));
        store.Add(Material.Create(MaterialArea.System, Guid.NewGuid(), 7, "Серебряная система", "", null, ["архив"]));
        store.Add(Material.Create(MaterialArea.World, Guid.NewGuid(), 8, "Серебряная кампания", "", null, ["архив"]));

        var page = await service.ListAsync(new Subject(SubjectType.User, 200), 7, MaterialArea.World,
            new MaterialListQuery(Search: " СЕРЕБРЯН "), default);

        var result = Assert.Single(page.Items);
        Assert.Equal(1, page.Total);
        Assert.Equal(visible.Id, result.Id);
        Assert.Equal("Серебряная башня", result.Title);
        Assert.Equal(new[] { "архив" }, result.Tags);
        Assert.True(result.IsPublic);
    }

    [Fact]
    public async Task CampaignMasterPublishesPrivateLocationForMemberWithExactMarkdownBody()
    {
        var campaignFixture = SheetServiceTests.CreateFixture();
        var store = new FakeWorldMaterialStore();
        var root = Path.Combine(Path.GetTempPath(), "tdn-world-material-tests-" + Guid.NewGuid().ToString("N"));
        var service = new WorldMaterialService(
            campaignFixture.Access,
            store,
            Options.Create(new WorldContentOptions { RootPath = root }),
            campaignFixture.Operations);
        var master = new Subject(SubjectType.User, 100);
        var member = new Subject(SubjectType.User, 200);
        var requestId = Guid.NewGuid();
        const string body = "# The Ashen Keep\n\n## Outer Wall\n\nA black stone curtain.\n\n### Gatehouse\n\nThe portcullis is sealed.";

        try
        {
            var created = await service.CreateAsync(master, 7, "locations", new WorldMaterialCreateRequest
            {
                RequestId = requestId,
                Title = "The Ashen Keep",
                Description = "A fortress above the pass.",
                Tags = ["fortress"],
                Body = body
            }, default);

            var id = created.Material.Id;
            Assert.NotEqual(requestId, id);
            Assert.False(created.Material.IsPublished);
            Assert.Equal(body, await File.ReadAllTextAsync(Path.Combine(root, "7", id.ToString("N") + ".md")));
            Assert.False(File.Exists(Path.Combine(root, "7", requestId.ToString("N") + ".md")));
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
    public async Task LocationCreationCreatesIndependentMaterialWithoutDocuments()
    {
        var campaignFixture = SheetServiceTests.CreateFixture();
        var store = new FakeMaterialStore();
        var root = Path.Combine(Path.GetTempPath(), "tdn-material-create-" + Guid.NewGuid().ToString("N"));
        var service = new MaterialApplicationService(
            campaignFixture.Access,
            store,
            new EmptyMaterialSettingsStore(),
            new MaterialFiles(Options.Create(new WorldContentOptions { RootPath = root })));
        var master = new Subject(SubjectType.User, 100);
        var fields = MaterialFields("Original title", "Original description", ["mountain", "road"], typeKey: "location");
        var original = await service.CreateAsync(master, 7, MaterialArea.World, fields, default);
        await service.PutAsync(master, 7, MaterialArea.World, original.Id,
            MaterialFields("Current title", "Current description", ["changed"], isPublic: true, typeKey: "location"), default);

        var createdAgain = await service.CreateAsync(master, 7, MaterialArea.World, fields, default);

        Assert.NotEqual(Guid.Empty, original.Id);
        Assert.NotEqual(Guid.Empty, createdAgain.Id);
        Assert.NotEqual(original.Id, createdAgain.Id);
        var savedOriginal = await service.GetAsync(master, 7, MaterialArea.World, original.Id, default);
        Assert.Equal("Current title", savedOriginal.Title);
        Assert.Equal("Current description", savedOriginal.Description);
        Assert.Equal(new[] { "changed" }, savedOriginal.Tags);
        Assert.Equal("location", savedOriginal.TypeKey);
        Assert.Equal("Original title", createdAgain.Title);
        Assert.Equal("Original description", createdAgain.Description);
        Assert.Equal(new[] { "mountain", "road" }, createdAgain.Tags);
        Assert.Equal("location", createdAgain.TypeKey);
        Assert.Equal(7, createdAgain.CampaignId);
        Assert.False(createdAgain.IsPublic);
        Assert.Equal(2, store.Materials.Count);
        Assert.False(Directory.Exists(root));
    }

    [Fact]
    public async Task CampaignMasterPublishesPrivateSystemRuleForMemberWithExactMarkdownBody()
    {
        var campaignFixture = SheetServiceTests.CreateFixture();
        var store = new FakeWorldMaterialStore();
        var root = Path.Combine(Path.GetTempPath(), "tdn-world-material-tests-" + Guid.NewGuid().ToString("N"));
        var service = new WorldMaterialService(
            campaignFixture.Access,
            store,
            Options.Create(new WorldContentOptions { RootPath = root }),
            campaignFixture.Operations);
        var master = new Subject(SubjectType.User, 100);
        var member = new Subject(SubjectType.User, 200);
        var requestId = Guid.NewGuid();
        const string body = "# Emberfall Rules\n\n## Momentum\n\nA hero gains momentum after a risky success.";
        const string secret = "# GM notes\n\nThe rule's origin is concealed.";

        try
        {
            var created = await service.CreateAsync(master, 7, "system", "rules", new WorldMaterialCreateRequest
            {
                RequestId = requestId,
                Title = "Emberfall Rules",
                Description = "Rules for momentum.",
                Tags = ["combat"],
                Body = body
            }, default);

            var id = created.Material.Id;
            Assert.NotEqual(requestId, id);
            Assert.False(created.Material.IsPublished);
            Assert.Equal(body, await File.ReadAllTextAsync(Path.Combine(root, "7", id.ToString("N") + ".md")));
            Assert.False(File.Exists(Path.Combine(root, "7", requestId.ToString("N") + ".md")));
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
            campaignFixture.Access,
            store,
            Options.Create(new WorldContentOptions { RootPath = root }),
            campaignFixture.Operations);
        var master = new Subject(SubjectType.User, 100);
        var member = new Subject(SubjectType.User, 200);
        var requestId = Guid.NewGuid();
        const string body = "# Public location\n\nThe old stone bridge.";
        const string secret = "# GM notes\n\nA hidden passage lies below.";
        const string updatedSecret = "# GM notes\n\nThe passage is guarded.";
        string bodyPath;
        string secretPath;

        try
        {
            var created = await service.CreateAsync(master, 7, "locations", new WorldMaterialCreateRequest
            {
                RequestId = requestId,
                Title = "Old Bridge",
                Description = "A crossing over the river.",
                Tags = ["bridge"],
                Body = body
            }, default);
            var id = created.Material.Id;
            bodyPath = Path.Combine(root, "7", id.ToString("N") + ".md");
            secretPath = Path.Combine(root, "7", id.ToString("N") + ".gm.md");
            Assert.NotEqual(requestId, id);
            Assert.False(File.Exists(Path.Combine(root, "7", requestId.ToString("N") + ".md")));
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

    private static WritableFields MaterialFields(
        string title,
        string description,
        string[] tags,
        bool? isPublic = null,
        string? typeKey = null)
    {
        var values = new Dictionary<string, WritableFieldValue>
        {
            ["title"] = new(WritableFieldValueKind.String, StringValue: title),
            ["description"] = new(WritableFieldValueKind.String, StringValue: description),
            ["tags"] = new(WritableFieldValueKind.Array, ArrayValue: tags
                .Select(tag => new WritableFieldValue(WritableFieldValueKind.String, StringValue: tag)).ToArray()),
            ["typeKey"] = new(typeKey is null ? WritableFieldValueKind.Null : WritableFieldValueKind.String, StringValue: typeKey)
        };
        if (isPublic is bool value)
            values["isPublic"] = new(WritableFieldValueKind.Boolean, BooleanValue: value);
        return new WritableFields(values);
    }

    private sealed class FakeMaterialStore : IMaterialStore
    {
        public List<Material> Materials { get; } = [];
        public Task<MaterialPage> ListAsync(MaterialArea area, MaterialListFilter filter, CancellationToken cancellationToken)
        {
            var query = Materials.Where(material => IsInScope(material, area, filter.CampaignId, filter.IsAdmin));
            if (filter.TypeKey is not null)
                query = query.Where(material => material.TypeKey == filter.TypeKey);
            if (filter.Tag is not null)
                query = query.Where(material => material.Tags.Contains(filter.Tag, StringComparer.Ordinal));
            if (filter.Search is not null)
                query = query.Where(material =>
                    material.Title.Contains(filter.Search, StringComparison.OrdinalIgnoreCase) ||
                    material.Description.Contains(filter.Search, StringComparison.OrdinalIgnoreCase) ||
                    material.Tags.Any(tag => tag.Contains(filter.Search, StringComparison.OrdinalIgnoreCase)));
            var selected = query.ToArray();
            return Task.FromResult(new MaterialPage(selected, selected.Length));
        }

        public Task<Material?> GetAsync(MaterialArea area, int campaignId, Guid materialId, bool isAdmin, CancellationToken cancellationToken) =>
            Task.FromResult(Materials.SingleOrDefault(material =>
                material.Id == materialId && IsInScope(material, area, campaignId, isAdmin)));

        private static bool IsInScope(Material material, MaterialArea area, int campaignId, bool isAdmin) =>
            material.CampaignId == campaignId &&
            (area == MaterialArea.World ? material is NewWorldMaterial : material is SystemMaterial) &&
            (isAdmin || material.IsPublic);

        public void Add(Material material) => Materials.Add(material);
        public void Remove(Material material) => Materials.Remove(material);
        public Task<TResult> WithCampaignLockAsync<TResult>(int campaignId, Func<CancellationToken, Task<TResult>> operation, CancellationToken cancellationToken) =>
            operation(cancellationToken);
    }

    private sealed class EmptyMaterialSettingsStore : IMaterialSettingsStore
    {
        public Task<MaterialSettings?> GetAsync(MaterialArea area, int campaignId, CancellationToken cancellationToken) =>
            Task.FromResult<MaterialSettings?>(null);
    }

    private sealed class FakeWorldMaterialStore : IWorldMaterialStore
    {
        private readonly Dictionary<(int CampaignId, string Scope, string Kind, Guid Id), LegacyWorldMaterial> materials = [];
        public int Count => materials.Count;
        public int CreateCount { get; private set; }

        public Task<IReadOnlyList<LegacyWorldMaterial>> ListAsync(int campaignId, string kind, CancellationToken ct) =>
            ListAsync(campaignId, "world", kind, ct);

        public Task<IReadOnlyList<LegacyWorldMaterial>> ListAsync(int campaignId, string scope, string kind, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<LegacyWorldMaterial>>(materials.Values
                .Where(x => x.CampaignId == campaignId && x.Scope == scope && x.Kind == kind)
                .ToArray());

        public Task<LegacyWorldMaterial?> GetAsync(int campaignId, string kind, Guid id, CancellationToken ct) =>
            GetAsync(campaignId, "world", kind, id, ct);

        public Task<LegacyWorldMaterial?> GetAsync(int campaignId, string scope, string kind, Guid id, CancellationToken ct) =>
            Task.FromResult(materials.TryGetValue((campaignId, scope, kind, id), out var material) ? material : null);

        public Task<LegacyWorldMaterial> CreateAsync(LegacyWorldMaterial material, CancellationToken ct)
        {
            CreateCount++;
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
