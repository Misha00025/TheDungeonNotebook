using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;

namespace CampaignService.Tests;

public class CampaignServiceTests
{
    [Fact]
    public async Task MissingSubjectCannotUseProtectedOperations()
    {
        var service = new CampaignApplicationService(CreateStore());

        var exception = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            service.ListAsync(null, new CampaignListQuery(), default));

        Assert.Equal(ApplicationFailureCategory.Unauthenticated, exception.Category);
        Assert.Equal("authentication_required", exception.Code);
    }

    [Fact]
    public async Task GroupCanReadOnlyItsCampaign()
    {
        var store = CreateStore();
        store.SeedCampaign(11);
        store.SeedCampaign(12);
        var service = new CampaignApplicationService(store);

        Assert.Equal(11, (await service.GetAsync(new Subject(SubjectType.Group, 11), 11, default)).Id);
        await AssertFailure(ApplicationFailureCategory.NotFound, "not_found",
            () => service.GetAsync(new Subject(SubjectType.Group, 11), 12, default));
    }

    [Fact]
    public async Task AdminGetsNotFoundForMissingCampaign()
    {
        var service = new CampaignApplicationService(CreateStore());

        await AssertFailure(ApplicationFailureCategory.NotFound, "not_found",
            () => service.GetAsync(new Subject(SubjectType.Admin, 1), 700, default));
    }

    [Fact]
    public async Task UnknownSubjectTypeIsForbiddenBeforeStoreAccess()
    {
        var store = CreateStore();
        store.SeedCampaign(31);
        var service = new CampaignApplicationService(store);

        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => service.GetAsync(new Subject((SubjectType)99, 1), 31, default));

        Assert.Equal(0, store.CampaignReads);
    }

    [Fact]
    public async Task UserListContainsOnlyMembershipCampaigns()
    {
        var store = CreateStore();
        store.SeedCampaign(1);
        store.SeedCampaign(2);
        store.SeedMember(1, 44, false);
        var service = new CampaignApplicationService(store);

        var result = await service.ListAsync(new Subject(SubjectType.User, 44), new CampaignListQuery(), default);

        Assert.Equal(new[] { 1 }, result.Items.Select(x => x.Id));
    }

    [Fact]
    public async Task UserCreatesOwnCampaignAsAdminAndCannotAssignAnotherUser()
    {
        var store = CreateStore();
        var service = new CampaignApplicationService(store);

        var created = await service.CreateAsync(new Subject(SubjectType.User, -12), NameFields("Name"), default);

        Assert.True(created.Permissions.CanWrite);
        Assert.True(created.Permissions.CanManageAccess);
        var createdMember = Assert.Single(store.Members);
        Assert.Equal(new CampaignMembership(-12, true), new CampaignMembership(createdMember.UserId, createdMember.IsAdmin));

        foreach (var oldField in new[] { "administratorUserId", "requestId" })
            await AssertFailure(ApplicationFailureCategory.InvalidInput, "non_writable_field",
                () => service.CreateAsync(new Subject(SubjectType.User, 12),
                    new WritableFields(new Dictionary<string, WritableFieldValue>
                    {
                        ["name"] = new(WritableFieldValueKind.String, StringValue: "Name"),
                        [oldField] = new(WritableFieldValueKind.Integer, IntegerValue: 13)
                    }), default));
    }

    [Fact]
    public async Task AdminCanCreateCampaignWithoutMembers()
    {
        var store = CreateStore();
        var service = new CampaignApplicationService(store);

        var created = await service.CreateAsync(new Subject(SubjectType.Admin, 1), NameFields("Name"), default);

        Assert.Empty(store.Members);
        Assert.True(created.Permissions.CanWrite);
        Assert.True(created.Permissions.CanManageAccess);
    }

    [Fact]
    public async Task GroupCannotCreateOrListUnscopedCampaigns()
    {
        var service = new CampaignApplicationService(CreateStore());
        var group = new Subject(SubjectType.Group, 2);

        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => service.ListAsync(group, new CampaignListQuery(), default));
        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => service.CreateAsync(group, NameFields("X"), default));
    }

    [Fact]
    public async Task RenameRequiresAdmin()
    {
        var store = CreateStore();
        store.SeedCampaign(3);
        store.SeedMember(3, 5, false);
        store.SeedMember(3, 6, true);
        var service = new CampaignApplicationService(store);

        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => service.PatchAsync(new Subject(SubjectType.User, 5), 3, NameFields("New"), default));

        var renamed = await service.PatchAsync(new Subject(SubjectType.User, 6), 3, NameFields("New"), default);
        Assert.Equal("New", renamed.Name);
    }

    [Fact]
    public async Task MemberInsertUpdateDeleteAndAccessUseCurrentMembership()
    {
        var store = CreateStore();
        store.SeedCampaign(8);
        store.SeedMember(8, 1, true);
        var access = new CampaignAccessService(store);
        var memberships = new CampaignMembershipApplicationService(access, store);
        var admin = new Subject(SubjectType.User, 1);

        var inserted = await memberships.PutAsync(admin, 8, -3, MemberFields(false), default);
        Assert.True(inserted.Created);
        Assert.Equal(new CampaignMembership(-3, false), inserted.Member);
        var updated = await memberships.PutAsync(admin, 8, -3, MemberFields(true), default);
        Assert.False(updated.Created);
        Assert.Equal(new CampaignMembership(-3, true), updated.Member);
        await memberships.DeleteAsync(admin, 8, -3, default);

        await AssertFailure(ApplicationFailureCategory.NotFound, "not_found",
            () => new CampaignApplicationService(store).GetAsync(new Subject(SubjectType.User, -3), 8, default));
    }

    [Fact]
    public async Task CreatedCampaignIncludesTemplateAndCreatorAccess()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var service = new CampaignApplicationService(fixture.Campaigns);
        var creator = new Subject(SubjectType.User, 71);

        var created = await service.CreateAsync(creator, NameFields("A"), default);

        var template = Assert.Single(fixture.Resources.Templates, x => x.CampaignId == created.Id);
        Assert.Equal("A", template.Name);
        Assert.Equal(created.Id, template.CampaignId);
        var current = await service.GetAsync(creator, created.Id, default);
        Assert.Equal(created.Id, current.Id);
        Assert.True(current.Permissions.CanWrite);
        Assert.True(current.Permissions.CanManageAccess);
    }

    private static SheetServiceTests.FakeCampaignStore CreateStore() =>
        new(new SheetServiceTests.FakeResourceStore());

    private static WritableFields NameFields(string name) => new(new Dictionary<string, WritableFieldValue>
    {
        ["name"] = new(WritableFieldValueKind.String, StringValue: name)
    });

    private static WritableFields MemberFields(bool isAdmin) => new(new Dictionary<string, WritableFieldValue>
    {
        ["isAdmin"] = new(WritableFieldValueKind.Boolean, BooleanValue: isAdmin)
    });

    private static async Task AssertFailure(
        ApplicationFailureCategory category,
        string code,
        Func<Task> action)
    {
        var exception = await Assert.ThrowsAsync<ApplicationFailureException>(action);
        Assert.Equal(category, exception.Category);
        Assert.Equal(code, exception.Code);
    }
}
