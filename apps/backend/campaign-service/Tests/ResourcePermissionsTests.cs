using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Http;
using Tdn.Campaigns.Sheets;
using CampaignApplicationService = Tdn.Campaigns.Campaigns.CampaignApplicationService;

namespace CampaignService.Tests;

public sealed class ResourcePermissionsTests
{
    private static readonly Subject Admin = new(SubjectType.Admin, 1);
    private static readonly Subject Group = new(SubjectType.Group, 7);
    private static readonly Subject CampaignAdmin = new(SubjectType.User, 100);
    private static readonly Subject Member = new(SubjectType.User, 200);

    [Fact]
    public async Task CampaignPermissionsUseCurrentMembershipAndCampaignScope()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var service = fixture.CampaignService();

        Assert.Equal(new CampaignPermissions(true, true), (await service.GetAsync(CampaignAdmin, 7, default)).Permissions);
        Assert.Equal(new CampaignPermissions(false, false), (await service.GetAsync(Member, 7, default)).Permissions);
        Assert.Equal(new CampaignPermissions(true, true), (await service.GetAsync(Group, 7, default)).Permissions);
        Assert.Equal(new CampaignPermissions(true, true), (await service.GetAsync(Admin, 7, default)).Permissions);
        await AssertFailure(ApplicationFailureCategory.NotFound, "not_found",
            () => service.GetAsync(new Subject(SubjectType.User, 999), 7, default));
        await AssertFailure(ApplicationFailureCategory.NotFound, "not_found",
            () => service.GetAsync(new Subject(SubjectType.Group, 8), 7, default));
        await AssertFailure(ApplicationFailureCategory.NotFound, "not_found",
            () => service.GetAsync(Admin, 999, default));
        await AssertInvalidSubjects(service);
    }

    [Fact]
    public async Task CharacterPermissionsUseOnlyCurrentSubjectAssignmentAndCurrentCampaignAdmin()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var character = await CreateCharacter(fixture);
        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, false, default);
        fixture.Campaigns.SeedMember(7, 201, false);
        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 201, true, default);
        fixture.Campaigns.SeedCampaign(8);
        fixture.Campaigns.SeedMember(8, 200, false);

        Assert.Equal(new CharacterPermissions(false, false), (await fixture.Characters.GetAsync(Member, 7, character.Id, default)).Permissions);
        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, true, default);
        Assert.Equal(new CharacterPermissions(true, false), (await fixture.Characters.GetAsync(Member, 7, character.Id, default)).Permissions);
        Assert.Equal(new CharacterPermissions(true, true), (await fixture.Characters.GetAsync(CampaignAdmin, 7, character.Id, default)).Permissions);
        Assert.Equal(new CharacterPermissions(true, true), (await fixture.Characters.GetAsync(Group, 7, character.Id, default)).Permissions);
        Assert.Equal(new CharacterPermissions(true, true), (await fixture.Characters.GetAsync(Admin, 7, character.Id, default)).Permissions);

        var unassigned = await CreateCharacter(fixture);
        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => fixture.Characters.GetAsync(Member, 7, unassigned.Id, default));
        await AssertFailure(ApplicationFailureCategory.Unauthenticated, "authentication_required",
            () => fixture.Characters.GetAsync(null, 7, character.Id, default));
        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => fixture.Characters.GetAsync(new Subject((SubjectType)99, 1), 7, character.Id, default));
        await AssertFailure(ApplicationFailureCategory.NotFound, "not_found",
            () => fixture.Characters.GetAsync(new Subject(SubjectType.User, 202), 8, character.Id, default));
        await AssertFailure(ApplicationFailureCategory.NotFound, "not_found",
            () => fixture.Characters.GetAsync(Member, 8, character.Id, default));
        await AssertFailure(ApplicationFailureCategory.NotFound, "not_found",
            () => fixture.Characters.GetAsync(Member, 7, Guid.NewGuid(), default));
    }

    [Fact]
    public async Task PermissionReadsReflectRevocationAndAdminChangesWithoutMongoAccess()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var character = await CreateCharacter(fixture);
        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, true, default);
        var contentReads = fixture.Content.ReadCount;
        var contentWrites = fixture.Content.WriteCount;
        var dataReads = fixture.Data.Reads;
        var dataWrites = fixture.Data.Writes;
        var name = character.Name;
        var importance = character.Importance;

        var granted = await fixture.CharacterAccess.RequireAsync(Member, 7, character.Id, false, default);
        Assert.True(granted.CanWrite);
        Assert.False(granted.CanManageAccess);
        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, false, default);
        var readOnly = await fixture.CharacterAccess.RequireAsync(Member, 7, character.Id, false, default);
        Assert.False(readOnly.CanWrite);
        Assert.False(readOnly.CanManageAccess);
        await fixture.Characters.DeleteAssignmentAsync(Admin, 7, character.Id, 200, default);
        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => fixture.CharacterAccess.RequireAsync(Member, 7, character.Id, false, default));

        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, false, default);
        fixture.Campaigns.SeedMember(7, 200, true);
        Assert.Equal(new CampaignPermissions(true, true), (await fixture.CampaignService().GetAsync(Member, 7, default)).Permissions);
        var promoted = await fixture.CharacterAccess.RequireAsync(Member, 7, character.Id, false, default);
        Assert.True(promoted.CanWrite);
        Assert.True(promoted.CanManageAccess);
        fixture.Campaigns.SeedMember(7, 200, false);
        Assert.Equal(new CampaignPermissions(false, false), (await fixture.CampaignService().GetAsync(Member, 7, default)).Permissions);
        var demoted = await fixture.CharacterAccess.RequireAsync(Member, 7, character.Id, false, default);
        Assert.False(demoted.CanWrite);
        Assert.False(demoted.CanManageAccess);

        fixture.Campaigns.RemoveMember(7, 200);
        await AssertFailure(ApplicationFailureCategory.NotFound, "not_found",
            () => fixture.CharacterAccess.RequireAsync(Member, 7, character.Id, false, default));
        Assert.Equal(contentReads, fixture.Content.ReadCount);
        Assert.Equal(contentWrites, fixture.Content.WriteCount);
        Assert.Equal(dataReads, fixture.Data.Reads);
        Assert.Equal(dataWrites, fixture.Data.Writes);
        Assert.Equal(name, character.Name);
        Assert.Equal(importance, character.Importance);
    }

    [Fact]
    public async Task PermissionsDoNotOpenGrantListsAndAgreeWithExistingWriteChecks()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var character = await CreateCharacter(fixture);
        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, true, default);

        Assert.Equal(new CampaignPermissions(false, false), (await fixture.CampaignService().GetAsync(Member, 7, default)).Permissions);
        Assert.Equal(new CharacterPermissions(true, false), (await fixture.Characters.GetAsync(Member, 7, character.Id, default)).Permissions);
        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => fixture.Memberships.ListAsync(Member, 7, default));
        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => fixture.Characters.ListAssignmentsAsync(Member, 7, character.Id, default));
        Assert.Equal(2, (await fixture.Memberships.ListAsync(CampaignAdmin, 7, default)).Count);
        Assert.Single(await fixture.Characters.ListAssignmentsAsync(CampaignAdmin, 7, character.Id, default));
        await fixture.Characters.PutAsync(Member, 7, character.Id,
            new CharacterUpdate("Updated", "", Importance.Secondary), default);
        var updated = await fixture.Characters.GetAsync(Member, 7, character.Id, default);
        Assert.Equal("Updated", updated.Metadata.Name);
        Assert.Equal(Importance.Secondary, updated.Metadata.Importance);

        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, false, default);
        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => fixture.Characters.PutAsync(Member, 7, character.Id,
                new CharacterUpdate("Denied", "", Importance.Background), default));
        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => fixture.CampaignService().PatchAsync(Member, 7, NameFields("Denied"), default));
        var unchanged = await fixture.Characters.GetAsync(Admin, 7, character.Id, default);
        Assert.Equal("Updated", unchanged.Metadata.Name);
        Assert.Equal(Importance.Secondary, unchanged.Metadata.Importance);
    }

    [Fact]
    public async Task ControllersReturnNoStorePermissionsForHeaderSubjectOnly()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var character = await CreateCharacter(fixture);
        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, false, default);
        var characterController = new CharactersController(fixture.Characters, fixture.Editing, fixture.Reads, null!);
        SetSubject(characterController, Member);

        Assert.Equal("{\"type\":0,\"id\":200}", characterController.HttpContext.Request.Headers["X-Subject"].ToString());
        var method = typeof(CharactersController).GetMethod(nameof(CharactersController.Get))!;
        AssertNoStore(method);
        Assert.Equal(new[] { "campaignId", "characterId", "ct" }, method.GetParameters().Select(x => x.Name));
        var action = await characterController.Get(7, character.Id.ToString("D"), default);
        var result = Assert.IsType<OkObjectResult>(action);
        var json = JsonSerializer.SerializeToElement(result.Value, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        var permissions = json.GetProperty("permissions");
        Assert.Equal(JsonValueKind.False, permissions.GetProperty("canWrite").ValueKind);
        Assert.False(permissions.GetProperty("canWrite").GetBoolean());
        Assert.Equal(JsonValueKind.False, permissions.GetProperty("canManageAccess").ValueKind);
        Assert.False(permissions.GetProperty("canManageAccess").GetBoolean());
    }

    [Fact]
    public async Task PermissionsAndExistingDtosSerializeWithoutCapabilityExpansion()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var character = await CreateCharacter(fixture);
        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, false, default);
        var permissions = JsonSerializer.SerializeToElement(
            (await fixture.Characters.GetAsync(Member, 7, character.Id, default)).Permissions,
            new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Assert.Equal(new[] { "canManageAccess", "canWrite" }, permissions.EnumerateObject().Select(x => x.Name).Order().ToArray());
        Assert.Equal(JsonValueKind.False, permissions.GetProperty("canWrite").ValueKind);
        Assert.Equal(JsonValueKind.False, permissions.GetProperty("canManageAccess").ValueKind);

        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        AssertNoPermissions(JsonSerializer.Serialize(new CampaignMetadata(7, "Campaign"), options));
        AssertNoPermissions(JsonSerializer.Serialize(character, options));
        AssertNoPermissions(JsonSerializer.Serialize(await fixture.Reads.GetRawAsync(Member, 7, character.Id, default), options));
    }

    private static async Task<CharacterMetadata> CreateCharacter(SheetServiceTests.Fixture fixture) =>
        await SheetServiceTests.CreateCharacter(fixture, new CharacterCreate("Character", null, null));

    private static async Task AssertInvalidSubjects(CampaignApplicationService service)
    {
        await AssertFailure(ApplicationFailureCategory.Unauthenticated, "authentication_required",
            () => service.GetAsync(null, 7, default));
        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => service.GetAsync(new Subject((SubjectType)99, 1), 7, default));
    }

    private static WritableFields NameFields(string name) => new(new Dictionary<string, WritableFieldValue>
    {
        ["name"] = new(WritableFieldValueKind.String, StringValue: name)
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

    private static void SetSubject(ControllerBase controller, Subject subject)
    {
        controller.ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() };
        controller.HttpContext.Request.Headers["X-Subject"] = JsonSerializer.Serialize(subject, new JsonSerializerOptions(JsonSerializerDefaults.Web)
        {
            DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull
        });
    }

    private static void AssertNoStore(System.Reflection.MethodInfo action)
    {
        var attribute = Assert.Single(action.GetCustomAttributes(typeof(ResponseCacheAttribute), false));
        var responseCache = Assert.IsType<ResponseCacheAttribute>(attribute);
        Assert.True(responseCache.NoStore);
        Assert.Equal(ResponseCacheLocation.None, responseCache.Location);
    }

    private static void AssertNoPermissions(string json)
    {
        using var document = JsonDocument.Parse(json);
        Assert.DoesNotContain(document.RootElement.EnumerateObject(), property =>
            property.Name.Contains("permission", StringComparison.OrdinalIgnoreCase) ||
            property.Name.Contains("capabilit", StringComparison.OrdinalIgnoreCase));
    }
}

internal static class ResourcePermissionsTestExtensions
{
    internal static CampaignApplicationService CampaignService(this SheetServiceTests.Fixture fixture) => new(fixture.Campaigns);
}
