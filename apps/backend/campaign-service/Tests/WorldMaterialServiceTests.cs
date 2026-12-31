using Microsoft.Extensions.Options;
using System.Text;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Materials;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.WorldContent;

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
            new FakeMaterialSettingsStore(),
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
        var store = new FakeMaterialStore();
        var root = Path.Combine(Path.GetTempPath(), "tdn-world-material-tests-" + Guid.NewGuid().ToString("N"));
        var service = new MaterialApplicationService(
            campaignFixture.Access,
            store,
            new FakeMaterialSettingsStore(),
            new MaterialFiles(Options.Create(new WorldContentOptions { RootPath = root })));
        var master = new Subject(SubjectType.User, 100);
        var member = new Subject(SubjectType.User, 200);
        const string body = "# The Ashen Keep\n\n## Outer Wall\n\nA black stone curtain.\n\n### Gatehouse\n\nThe portcullis is sealed.";

        try
        {
            var created = await service.CreateAsync(master, 7, MaterialArea.World,
                MaterialFields("The Ashen Keep", "A fortress above the pass.", ["fortress"], typeKey: "location"), default);
            var id = created.Id;
            Assert.False(created.IsPublic);
            Assert.False(Directory.Exists(root));
            await service.PutDocumentAsync(master, 7, MaterialArea.World, id, MaterialDocument.Content,
                Encoding.UTF8.GetBytes(body), default);
            var privateList = await service.ListAsync(member, 7, MaterialArea.World, new MaterialListQuery(), default);
            Assert.Empty(privateList.Items);
            Assert.Equal(0, privateList.Total);
            var privateCard = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
                service.GetAsync(member, 7, MaterialArea.World, id, default));
            Assert.Equal(ApplicationFailureCategory.NotFound, privateCard.Category);
            Assert.Equal("not_found", privateCard.Code);
            var privateRead = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
                service.GetDocumentAsync(member, 7, MaterialArea.World, id, MaterialDocument.Content, default));
            Assert.Equal(ApplicationFailureCategory.NotFound, privateRead.Category);
            Assert.Equal("not_found", privateRead.Code);

            await service.PatchAsync(master, 7, MaterialArea.World, id, MaterialFields(isPublic: true), default);
            var visible = await service.GetAsync(member, 7, MaterialArea.World, id, default);
            Assert.Equal("The Ashen Keep", visible.Title);
            Assert.Equal("A fortress above the pass.", visible.Description);
            Assert.Equal(new[] { "fortress" }, visible.Tags);
            Assert.Equal("location", visible.TypeKey);
            Assert.True(visible.IsPublic);
            Assert.Equal(Encoding.UTF8.GetBytes(body),
                await service.GetDocumentAsync(member, 7, MaterialArea.World, id, MaterialDocument.Content, default));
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
            new FakeMaterialSettingsStore(),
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
        var store = new FakeMaterialStore();
        var root = Path.Combine(Path.GetTempPath(), "tdn-world-material-tests-" + Guid.NewGuid().ToString("N"));
        var service = new MaterialApplicationService(
            campaignFixture.Access,
            store,
            new FakeMaterialSettingsStore(),
            new MaterialFiles(Options.Create(new WorldContentOptions { RootPath = root })));
        var master = new Subject(SubjectType.User, 100);
        var member = new Subject(SubjectType.User, 200);
        const string body = "# Emberfall Rules\n\n## Momentum\n\nA hero gains momentum after a risky success.";
        const string secret = "# GM notes\n\nThe rule's origin is concealed.";

        try
        {
            var created = await service.CreateAsync(master, 7, MaterialArea.System,
                MaterialFields("Emberfall Rules", "Rules for momentum.", ["combat"], typeKey: "rule"), default);
            var id = created.Id;
            await service.PutDocumentAsync(master, 7, MaterialArea.System, id, MaterialDocument.Content,
                Encoding.UTF8.GetBytes(body), default);
            await service.PutDocumentAsync(master, 7, MaterialArea.System, id, MaterialDocument.Secrets,
                Encoding.UTF8.GetBytes(secret), default);

            var privateList = await service.ListAsync(member, 7, MaterialArea.System, new MaterialListQuery(), default);
            Assert.Empty(privateList.Items);
            Assert.Equal(0, privateList.Total);
            var privateRead = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
                service.GetDocumentAsync(member, 7, MaterialArea.System, id, MaterialDocument.Content, default));
            Assert.Equal(ApplicationFailureCategory.NotFound, privateRead.Category);
            Assert.Equal("not_found", privateRead.Code);
            var wrongArea = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
                service.GetAsync(master, 7, MaterialArea.World, id, default));
            Assert.Equal(ApplicationFailureCategory.NotFound, wrongArea.Category);
            Assert.Equal("not_found", wrongArea.Code);

            await service.PatchAsync(master, 7, MaterialArea.System, id, MaterialFields(isPublic: true), default);
            var visible = await service.GetAsync(member, 7, MaterialArea.System, id, default);
            Assert.Equal("Emberfall Rules", visible.Title);
            Assert.Equal("Rules for momentum.", visible.Description);
            Assert.Equal("rule", visible.TypeKey);
            Assert.Equal(new[] { "combat" }, visible.Tags);
            Assert.True(visible.IsPublic);
            Assert.Equal(Encoding.UTF8.GetBytes(body),
                await service.GetDocumentAsync(member, 7, MaterialArea.System, id, MaterialDocument.Content, default));
            var secretsDenied = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
                service.GetDocumentAsync(member, 7, MaterialArea.System, id, MaterialDocument.Secrets, default));
            Assert.Equal(ApplicationFailureCategory.Forbidden, secretsDenied.Category);
            Assert.Equal("forbidden", secretsDenied.Code);

            var replacementDenied = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
                service.PutDocumentAsync(member, 7, MaterialArea.System, id, MaterialDocument.Content,
                    Encoding.UTF8.GetBytes("member replacement"), default));
            Assert.Equal(ApplicationFailureCategory.Forbidden, replacementDenied.Category);
            Assert.Equal("forbidden", replacementDenied.Code);
            var clearDenied = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
                service.PutDocumentAsync(member, 7, MaterialArea.System, id, MaterialDocument.Secrets, [], default));
            Assert.Equal(ApplicationFailureCategory.Forbidden, clearDenied.Category);
            Assert.Equal("forbidden", clearDenied.Code);
            Assert.Equal(Encoding.UTF8.GetBytes(body),
                await service.GetDocumentAsync(master, 7, MaterialArea.System, id, MaterialDocument.Content, default));
            Assert.Equal(Encoding.UTF8.GetBytes(secret),
                await service.GetDocumentAsync(master, 7, MaterialArea.System, id, MaterialDocument.Secrets, default));
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, true);
        }
    }

    [Fact]
    public async Task RenamingSelectedMaterialTypePreservesSelectionAndRejectsRemovalWithoutChangingSettings()
    {
        var campaignFixture = SheetServiceTests.CreateFixture();
        var store = new FakeMaterialStore();
        var settings = new FakeMaterialSettingsStore();
        var root = Path.Combine(Path.GetTempPath(), "tdn-material-settings-" + Guid.NewGuid().ToString("N"));
        var service = new MaterialApplicationService(
            campaignFixture.Access,
            store,
            settings,
            new MaterialFiles(Options.Create(new WorldContentOptions { RootPath = root })));
        var master = new Subject(SubjectType.User, 100);
        var initialTypes = new[] { new MaterialType("faction", "Faction"), new MaterialType("region", "Region") };

        await service.PutSettingsAsync(master, 7, MaterialArea.World, MaterialSettingsFields(initialTypes), default);
        var created = await service.CreateAsync(master, 7, MaterialArea.World,
            MaterialFields("The Ember Pact", "", [], typeKey: "faction"), default);

        var renamedTypes = new[] { new MaterialType("region", "Territory"), new MaterialType("faction", "Alliance") };
        await service.PatchSettingsAsync(master, 7, MaterialArea.World, MaterialSettingsFields(renamedTypes), default);

        var renamed = await service.GetSettingsAsync(master, 7, MaterialArea.World, default);
        Assert.Equal(renamedTypes, renamed.Types);
        Assert.Equal("faction", (await service.GetAsync(master, 7, MaterialArea.World, created.Id, default)).TypeKey);

        var proposedTypes = new[] { new MaterialType("region", "Realm") };
        var exception = await Assert.ThrowsAsync<SettingOptionInUseException>(() =>
            service.PutSettingsAsync(master, 7, MaterialArea.World, MaterialSettingsFields(proposedTypes), default));

        Assert.Equal(ApplicationFailureCategory.Conflict, exception.Category);
        Assert.Equal("setting_option_in_use", exception.Code);
        Assert.Equal("faction", exception.Key);
        Assert.Equal(1, exception.UsageCount);
        var unchanged = await service.GetSettingsAsync(master, 7, MaterialArea.World, default);
        Assert.Equal(renamedTypes, unchanged.Types);
        Assert.Equal("faction", (await service.GetAsync(master, 7, MaterialArea.World, created.Id, default)).TypeKey);
    }

    [Fact]
    public async Task CampaignMasterManagesSecretWithoutChangingPublishedMaterialVisibleToMember()
    {
        var campaignFixture = SheetServiceTests.CreateFixture();
        var store = new FakeMaterialStore();
        var root = Path.Combine(Path.GetTempPath(), "tdn-world-material-tests-" + Guid.NewGuid().ToString("N"));
        var service = new MaterialApplicationService(
            campaignFixture.Access,
            store,
            new FakeMaterialSettingsStore(),
            new MaterialFiles(Options.Create(new WorldContentOptions { RootPath = root })));
        var master = new Subject(SubjectType.User, 100);
        var member = new Subject(SubjectType.User, 200);
        const string body = "# Public location\n\nThe old stone bridge.";
        const string secret = "# GM notes\n\nA hidden passage lies below.";
        const string updatedSecret = "# GM notes\n\nThe passage is guarded.";

        try
        {
            var created = await service.CreateAsync(master, 7, MaterialArea.World,
                MaterialFields("Old Bridge", "A crossing over the river.", ["bridge"], typeKey: "location"), default);
            var id = created.Id;
            await service.PutDocumentAsync(master, 7, MaterialArea.World, id, MaterialDocument.Content,
                Encoding.UTF8.GetBytes(body), default);
            await service.PatchAsync(master, 7, MaterialArea.World, id, MaterialFields(isPublic: true), default);

            Assert.Empty(await service.GetDocumentAsync(master, 7, MaterialArea.World, id, MaterialDocument.Secrets, default));
            await service.PutDocumentAsync(master, 7, MaterialArea.World, id, MaterialDocument.Secrets,
                Encoding.UTF8.GetBytes(secret), default);
            Assert.Equal(Encoding.UTF8.GetBytes(secret),
                await service.GetDocumentAsync(master, 7, MaterialArea.World, id, MaterialDocument.Secrets, default));
            await service.PutDocumentAsync(master, 7, MaterialArea.World, id, MaterialDocument.Secrets,
                Encoding.UTF8.GetBytes(updatedSecret), default);

            var deniedRead = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
                service.GetDocumentAsync(member, 7, MaterialArea.World, id, MaterialDocument.Secrets, default));
            Assert.Equal(ApplicationFailureCategory.Forbidden, deniedRead.Category);
            Assert.Equal("forbidden", deniedRead.Code);
            var deniedWrite = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
                service.PutDocumentAsync(member, 7, MaterialArea.World, id, MaterialDocument.Secrets,
                    Encoding.UTF8.GetBytes("member replacement"), default));
            Assert.Equal(ApplicationFailureCategory.Forbidden, deniedWrite.Category);
            Assert.Equal("forbidden", deniedWrite.Code);
            var deniedClear = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
                service.PutDocumentAsync(member, 7, MaterialArea.World, id, MaterialDocument.Secrets, [], default));
            Assert.Equal(ApplicationFailureCategory.Forbidden, deniedClear.Category);
            Assert.Equal("forbidden", deniedClear.Code);

            Assert.Equal(Encoding.UTF8.GetBytes(updatedSecret),
                await service.GetDocumentAsync(master, 7, MaterialArea.World, id, MaterialDocument.Secrets, default));
            Assert.Equal(Encoding.UTF8.GetBytes(body),
                await service.GetDocumentAsync(member, 7, MaterialArea.World, id, MaterialDocument.Content, default));
            var visible = await service.GetAsync(member, 7, MaterialArea.World, id, default);
            Assert.Equal("Old Bridge", visible.Title);
            Assert.Equal("A crossing over the river.", visible.Description);
            Assert.Equal(new[] { "bridge" }, visible.Tags);
            Assert.Equal("location", visible.TypeKey);
            Assert.True(visible.IsPublic);

            await service.PutDocumentAsync(master, 7, MaterialArea.World, id, MaterialDocument.Secrets, [], default);
            Assert.Empty(await service.GetDocumentAsync(master, 7, MaterialArea.World, id, MaterialDocument.Secrets, default));
            Assert.Equal(Encoding.UTF8.GetBytes(body),
                await service.GetDocumentAsync(member, 7, MaterialArea.World, id, MaterialDocument.Content, default));
            visible = await service.GetAsync(member, 7, MaterialArea.World, id, default);
            Assert.Equal("Old Bridge", visible.Title);
            Assert.Equal(new[] { "bridge" }, visible.Tags);
            Assert.True(visible.IsPublic);

            await service.PutDocumentAsync(master, 7, MaterialArea.World, id, MaterialDocument.Secrets,
                Encoding.UTF8.GetBytes(updatedSecret), default);
            await service.PutDocumentAsync(master, 7, MaterialArea.World, id, MaterialDocument.Content, [], default);
            Assert.Empty(await service.GetDocumentAsync(member, 7, MaterialArea.World, id, MaterialDocument.Content, default));
            Assert.Equal(Encoding.UTF8.GetBytes(updatedSecret),
                await service.GetDocumentAsync(master, 7, MaterialArea.World, id, MaterialDocument.Secrets, default));
            visible = await service.GetAsync(member, 7, MaterialArea.World, id, default);
            Assert.Equal("Old Bridge", visible.Title);
            Assert.Equal(new[] { "bridge" }, visible.Tags);
            Assert.True(visible.IsPublic);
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

    private static WritableFields MaterialFields(bool isPublic) =>
        new(new Dictionary<string, WritableFieldValue>
        {
            ["isPublic"] = new(WritableFieldValueKind.Boolean, BooleanValue: isPublic)
        });

    private static WritableFields MaterialSettingsFields(params MaterialType[] types) =>
        new(new Dictionary<string, WritableFieldValue>
        {
            ["types"] = new(WritableFieldValueKind.Array, ArrayValue: types.Select(type =>
                new WritableFieldValue(WritableFieldValueKind.Object, ObjectValue: new Dictionary<string, WritableFieldValue>
                {
                    ["key"] = new(WritableFieldValueKind.String, StringValue: type.Key),
                    ["name"] = new(WritableFieldValueKind.String, StringValue: type.Name)
                })).ToArray())
        });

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

        public Task<IReadOnlyDictionary<string, int>> CountTypeUsageAsync(
            MaterialArea area,
            int campaignId,
            IReadOnlyList<string> removedKeys,
            CancellationToken cancellationToken)
        {
            var usage = Materials
                .Where(material => IsInScope(material, area, campaignId, isAdmin: true) && material.TypeKey is not null)
                .Where(material => removedKeys.Contains(material.TypeKey!, StringComparer.Ordinal))
                .GroupBy(material => material.TypeKey!, StringComparer.Ordinal)
                .ToDictionary(group => group.Key, group => group.Count(), StringComparer.Ordinal);
            return Task.FromResult<IReadOnlyDictionary<string, int>>(usage);
        }

        private static bool IsInScope(Material material, MaterialArea area, int campaignId, bool isAdmin) =>
            material.CampaignId == campaignId &&
            (area == MaterialArea.World ? material is WorldMaterial : material is SystemMaterial) &&
            (isAdmin || material.IsPublic);

        public void Add(Material material) => Materials.Add(material);
        public void Remove(Material material) => Materials.Remove(material);
        public Task<TResult> WithCampaignLockAsync<TResult>(int campaignId, Func<CancellationToken, Task<TResult>> operation, CancellationToken cancellationToken) =>
            operation(cancellationToken);
    }

    private sealed class FakeMaterialSettingsStore : IMaterialSettingsStore
    {
        private readonly Dictionary<(MaterialArea Area, int CampaignId), MaterialSettings> values = [];

        public Task<MaterialSettings?> GetAsync(MaterialArea area, int campaignId, CancellationToken cancellationToken) =>
            Task.FromResult(values.GetValueOrDefault((area, campaignId)));

        public Task SetAsync(
            MaterialArea area,
            int campaignId,
            MaterialSettings value,
            CancellationToken cancellationToken)
        {
            values[(area, campaignId)] = value;
            return Task.CompletedTask;
        }
    }

}
