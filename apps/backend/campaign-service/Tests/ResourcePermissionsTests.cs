using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Computation;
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

        Assert.Equal(new ResourcePermissionsDto(true, true, true), await GetCampaignPermissions(service, CampaignAdmin, 7));
        Assert.Equal(new ResourcePermissionsDto(true, false, false), await GetCampaignPermissions(service, Member, 7));
        Assert.Equal(new ResourcePermissionsDto(true, true, true), await GetCampaignPermissions(service, Group, 7));
        Assert.Equal(new ResourcePermissionsDto(true, true, true), await GetCampaignPermissions(service, Admin, 7));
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
        var character = SeedCharacter(fixture, 7);
        fixture.Resources.Assignments.Add(new CharacterAssignment { CampaignId = 7, CharacterId = character.Id, UserId = 200, CanWrite = false });
        fixture.Resources.Assignments.Add(new CharacterAssignment { CampaignId = 7, CharacterId = character.Id, UserId = 201, CanWrite = true });
        fixture.Campaigns.SeedMember(7, 201, false);
        fixture.Resources.SeedMember(7, 201);
        fixture.Campaigns.SeedCampaign(8);
        fixture.Campaigns.SeedMember(8, 200, false);
        fixture.Resources.SeedMember(8, 200);

        Assert.Equal(new ResourcePermissionsDto(true, false, false), await fixture.Sheets.GetCharacterPermissionsAsync(Member, 7, character.Id, default));
        fixture.Resources.Assignments.Single(x => x.UserId == 200).CanWrite = true;
        Assert.Equal(new ResourcePermissionsDto(true, true, false), await fixture.Sheets.GetCharacterPermissionsAsync(Member, 7, character.Id, default));
        Assert.Equal(new ResourcePermissionsDto(true, true, true), await fixture.Sheets.GetCharacterPermissionsAsync(CampaignAdmin, 7, character.Id, default));
        Assert.Equal(new ResourcePermissionsDto(true, true, true), await fixture.Sheets.GetCharacterPermissionsAsync(Group, 7, character.Id, default));
        Assert.Equal(new ResourcePermissionsDto(true, true, true), await fixture.Sheets.GetCharacterPermissionsAsync(Admin, 7, character.Id, default));

        var unassigned = SeedCharacter(fixture, 7);
        await AssertStatus(403, () => fixture.Sheets.GetCharacterPermissionsAsync(Member, 7, unassigned.Id, default));
        await AssertFailure(ApplicationFailureCategory.Unauthenticated, "authentication_required",
            () => fixture.Sheets.GetCharacterPermissionsAsync(null, 7, character.Id, default));
        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => fixture.Sheets.GetCharacterPermissionsAsync(new Subject((SubjectType)99, 1), 7, character.Id, default));
        await AssertFailure(ApplicationFailureCategory.NotFound, "not_found",
            () => fixture.Sheets.GetCharacterPermissionsAsync(new Subject(SubjectType.User, 202), 8, character.Id, default));
        await AssertStatus(404, () => fixture.Sheets.GetCharacterPermissionsAsync(Member, 8, character.Id, default));
        await AssertStatus(404, () => fixture.Sheets.GetCharacterPermissionsAsync(Member, 7, Guid.NewGuid(), default));
    }

    [Fact]
    public async Task PermissionReadsReflectRevocationAndAdminChangesWithoutMongoAccess()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var character = SeedCharacter(fixture, 7);
        var assignment = new CharacterAssignment { CampaignId = 7, CharacterId = character.Id, UserId = 200, CanWrite = true };
        fixture.Resources.Assignments.Add(assignment);
        var readCount = fixture.Content.ReadCount;
        var writeCount = fixture.Content.WriteCount;
        var characterRevision = character.MetadataRevision;

        Assert.Equal(new ResourcePermissionsDto(true, true, false), await fixture.Sheets.GetCharacterPermissionsAsync(Member, 7, character.Id, default));
        assignment.CanWrite = false;
        Assert.Equal(new ResourcePermissionsDto(true, false, false), await fixture.Sheets.GetCharacterPermissionsAsync(Member, 7, character.Id, default));
        fixture.Resources.Assignments.Remove(assignment);
        await AssertStatus(403, () => fixture.Sheets.GetCharacterPermissionsAsync(Member, 7, character.Id, default));

        fixture.Resources.Assignments.Add(assignment);
        fixture.Campaigns.SeedMember(7, 200, true);
        Assert.Equal(new ResourcePermissionsDto(true, true, true), await GetCampaignPermissions(fixture.CampaignService(), Member, 7));
        Assert.Equal(new ResourcePermissionsDto(true, true, true), await fixture.Sheets.GetCharacterPermissionsAsync(Member, 7, character.Id, default));
        fixture.Campaigns.SeedMember(7, 200, false);
        Assert.Equal(new ResourcePermissionsDto(true, false, false), await GetCampaignPermissions(fixture.CampaignService(), Member, 7));
        Assert.Equal(new ResourcePermissionsDto(true, false, false), await fixture.Sheets.GetCharacterPermissionsAsync(Member, 7, character.Id, default));

        fixture.Campaigns.RemoveMember(7, 200);
        await AssertFailure(ApplicationFailureCategory.NotFound, "not_found",
            () => fixture.Sheets.GetCharacterPermissionsAsync(Member, 7, character.Id, default));
        Assert.Equal(readCount, fixture.Content.ReadCount);
        Assert.Equal(writeCount, fixture.Content.WriteCount);
        Assert.Equal(characterRevision, character.MetadataRevision);
    }

    [Fact]
    public async Task PermissionsDoNotOpenGrantListsAndAgreeWithExistingWriteChecks()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var character = SeedCharacter(fixture, 7);
        fixture.Resources.Assignments.Add(new CharacterAssignment { CampaignId = 7, CharacterId = character.Id, UserId = 200, CanWrite = true });

        Assert.Equal(new ResourcePermissionsDto(true, false, false), await GetCampaignPermissions(fixture.CampaignService(), Member, 7));
        Assert.Equal(new ResourcePermissionsDto(true, true, false), await fixture.Sheets.GetCharacterPermissionsAsync(Member, 7, character.Id, default));
        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => fixture.Memberships.ListAsync(Member, 7, default));
        await AssertStatus(403, () => fixture.Sheets.ListAssignmentsAsync(Member, 7, character.Id, default));
        Assert.Equal(2, (await fixture.Memberships.ListAsync(CampaignAdmin, 7, default)).Count);
        Assert.Single(await fixture.Sheets.ListAssignmentsAsync(CampaignAdmin, 7, character.Id, default));
        var updated = await fixture.Sheets.UpdateCharacterAsync(Member, 7, character.Id,
            new CharacterUpdateRequest { Name = "Updated", Importance = Importance.Secondary, ExpectedRevision = 1 }, default);
        Assert.Equal(2, updated.MetadataRevision);

        fixture.Resources.Assignments.Single().CanWrite = false;
        await AssertStatus(403, () => fixture.Sheets.UpdateCharacterAsync(Member, 7, character.Id,
            new CharacterUpdateRequest { Name = "Denied", Importance = Importance.Secondary, ExpectedRevision = 2 }, default));
        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => fixture.CampaignService().PatchAsync(Member, 7, NameFields("Denied"), default));
    }

    [Fact]
    public async Task ControllersReturnNoStorePermissionsForHeaderSubjectOnly()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var character = SeedCharacter(fixture, 7);
        fixture.Resources.Assignments.Add(new CharacterAssignment { CampaignId = 7, CharacterId = character.Id, UserId = 200, CanWrite = false });
        var computedSheets = new ComputedSheetService(fixture.Resources, fixture.Content, fixture.Sheets);
        var characterController = new CharactersController(fixture.Sheets, null!, null!, null!, computedSheets);
        SetSubject(characterController, Member);

        Assert.Equal("{\"type\":0,\"id\":200}", characterController.HttpContext.Request.Headers["X-Subject"].ToString());
        AssertNoStore(typeof(CharactersController).GetMethod(nameof(CharactersController.Permissions))!);
        Assert.Equal(new[] { "campaignId", "characterId", "cancellationToken" }, typeof(CharactersController).GetMethod(nameof(CharactersController.Permissions))!.GetParameters().Select(x => x.Name));
        AssertControllerResult(await characterController.Permissions(7, character.Id, default), new ResourcePermissionsDto(true, false, false));
    }

    [Fact]
    public void PermissionsAndExistingDtosSerializeWithoutCapabilityExpansion()
    {
        var permissions = JsonSerializer.SerializeToElement(new ResourcePermissionsDto(true, false, false), new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Assert.Equal(new[] { "canManageAccess", "canRead", "canWrite" }, permissions.EnumerateObject().Select(x => x.Name).Order().ToArray());
        Assert.All(permissions.EnumerateObject(), property => Assert.Contains(property.Value.ValueKind, new[] { JsonValueKind.True, JsonValueKind.False }));
        Assert.Equal(JsonValueKind.True, permissions.GetProperty("canRead").ValueKind);
        Assert.Equal(JsonValueKind.False, permissions.GetProperty("canWrite").ValueKind);
        Assert.Equal(JsonValueKind.False, permissions.GetProperty("canManageAccess").ValueKind);

        AssertNoPermissions(JsonSerializer.Serialize(new CampaignMetadata(7, "Campaign"), new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        AssertNoPermissions(JsonSerializer.Serialize(new CharacterMetadataDto(Guid.NewGuid(), 7, "Character", Importance.Background, 1), new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        AssertNoPermissions(JsonSerializer.Serialize(new CharacterSheetEnvelope(1, 1, string.Empty, []), new JsonSerializerOptions(JsonSerializerDefaults.Web)));
    }

    private static CharacterMetadata SeedCharacter(SheetServiceTests.Fixture fixture, int campaignId)
    {
        var character = new CharacterMetadata { Id = Guid.NewGuid(), CampaignId = campaignId, Name = "Character" };
        fixture.Resources.Characters.Add(character);
        return character;
    }

    private static async Task AssertInvalidSubjects(CampaignApplicationService service)
    {
        await AssertFailure(ApplicationFailureCategory.Unauthenticated, "authentication_required",
            () => service.GetAsync(null, 7, default));
        await AssertFailure(ApplicationFailureCategory.Forbidden, "forbidden",
            () => service.GetAsync(new Subject((SubjectType)99, 1), 7, default));
    }

    private static async Task<ResourcePermissionsDto> GetCampaignPermissions(
        CampaignApplicationService service,
        Subject subject,
        int campaignId)
    {
        var campaign = await service.GetAsync(subject, campaignId, default);
        return new ResourcePermissionsDto(true, campaign.Permissions.CanWrite, campaign.Permissions.CanManageAccess);
    }

    private static WritableFields NameFields(string name) => new(new Dictionary<string, WritableFieldValue>
    {
        ["name"] = new(WritableFieldValueKind.String, StringValue: name)
    });

    private static async Task AssertStatus(int status, Func<Task> action)
    {
        var exception = await Assert.ThrowsAsync<DomainException>(action);
        Assert.Equal(status, exception.StatusCode);
    }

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

    private static void AssertControllerResult<T>(ActionResult<T> action, ResourcePermissionsDto expected)
    {
        var result = Assert.IsType<OkObjectResult>(action.Result);
        Assert.Equal(expected, Assert.IsType<ResourcePermissionsDto>(result.Value));
    }

    private static void AssertNoPermissions(string json)
    {
        using var document = JsonDocument.Parse(json);
        Assert.DoesNotContain(document.RootElement.EnumerateObject(), property => property.Name.Contains("permission", StringComparison.OrdinalIgnoreCase) || property.Name.Contains("capabilit", StringComparison.OrdinalIgnoreCase));
    }
}

internal static class ResourcePermissionsTestExtensions
{
    internal static CampaignApplicationService CampaignService(this SheetServiceTests.Fixture fixture) => new(fixture.Campaigns);
}
