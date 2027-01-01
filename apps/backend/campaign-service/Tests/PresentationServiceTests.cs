using System.Text.Json;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Views;

namespace CampaignService.Tests;

public class PresentationServiceTests
{
    private static readonly Subject Admin = new(SubjectType.Admin, 9);

    [Fact]
    public async Task DefinitionReadPolicyAppliesBeforePresentationDataIsRead()
    {
        var fixture = SheetServiceTests.CreateFixture(membersCanReadDefinitions: false);

        var denied = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Presentation.GetAsync(new Subject(SubjectType.User, 200), 7, default));

        Assert.Equal(ApplicationFailureCategory.Forbidden, denied.Category);
        Assert.Equal("forbidden", denied.Code);
        Assert.Equal(0, fixture.Data.Reads);
    }

    [Fact]
    public async Task MissingConfigReadsEmptyWithoutWriteAndResolveReturnsSelectedViewAndParams()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var before = fixture.Data.Writes;

        var empty = await fixture.Presentation.GetAsync(Admin, 7, default);

        Assert.Empty(empty.Defaults);
        Assert.Empty(empty.ContextParams);
        Assert.Equal(before, fixture.Data.Writes);

        var view = await fixture.Views.CreateAsync(Admin, 7, "View", default);
        var viewData = new ViewData(
            [new Layout("root", "Root", Json("""{"opaque":["value",null]}"""), [])]);
        await fixture.Views.PutDataAsync(Admin, 7, view.Metadata.Id, viewData, default);
        var created = await fixture.Presentation.PutAsync(Admin, 7, new PresentationSettings(
            new Dictionary<string, Guid> { ["future/custom-context"] = view.Metadata.Id },
            new Dictionary<string, JsonElement>
            {
                ["future/custom-context"] = Json("""{"unknown":[1,true,null]}"""),
                ["future/unconfigured-context"] = Json("null")
            }), default);

        Assert.Equal(view.Metadata.Id, created.Defaults["future/custom-context"]);
        Assert.Equal(JsonValueKind.Null, created.ContextParams["future/unconfigured-context"].ValueKind);
        var resolved = await fixture.Presentation.ResolveAsync(Admin, 7, "future/custom-context", default);
        Assert.Equal("future/custom-context", resolved.ContextKey);
        Assert.Equal(view.Metadata, resolved.View.Metadata);
        Assert.Equal(viewData, resolved.View.Data);
        Assert.Equal(JsonValueKind.Array, resolved.ContextParams!.Value.GetProperty("unknown").ValueKind);
    }

    [Fact]
    public async Task PutReplacesSettingsWithoutCasAndRejectsForeignViewWithoutChangingSettings()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var view = await fixture.Views.CreateAsync(Admin, 7, "Owned", default);
        var first = await fixture.Presentation.PutAsync(Admin, 7, new PresentationSettings(
            new Dictionary<string, Guid> { ["custom"] = view.Metadata.Id },
            new Dictionary<string, JsonElement> { ["custom"] = Json("""{"value":1}""") }), default);
        var replacement = await fixture.Presentation.PutAsync(Admin, 7, new PresentationSettings(
            new Dictionary<string, Guid>(),
            new Dictionary<string, JsonElement> { ["other"] = Json("null") }), default);

        Assert.Contains("custom", first.Defaults.Keys);
        Assert.Empty(replacement.Defaults);
        Assert.DoesNotContain("custom", replacement.ContextParams.Keys);
        Assert.Equal(JsonValueKind.Null, replacement.ContextParams["other"].ValueKind);

        fixture.Campaigns.SeedCampaign(8);
        var foreignId = Guid.NewGuid();
        fixture.Resources.Views.Add(new Tdn.Campaigns.Sheets.ViewMetadata
        {
            Id = foreignId, CampaignId = 8, Name = "Foreign"
        });
        var invalid = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Presentation.PutAsync(Admin, 7, new PresentationSettings(
                new Dictionary<string, Guid> { ["custom"] = foreignId },
                new Dictionary<string, JsonElement>()), default));
        Assert.Equal(ApplicationFailureCategory.InvalidInput, invalid.Category);
        Assert.Equal("invalid_view", invalid.Code);
        var unchanged = await fixture.Presentation.GetAsync(Admin, 7, default);
        Assert.Equal(replacement.Defaults, unchanged.Defaults);
        Assert.Equal(replacement.ContextParams["other"].GetRawText(), unchanged.ContextParams["other"].GetRawText());
    }

    private static JsonElement Json(string json)
    {
        using var document = JsonDocument.Parse(json);
        return document.RootElement.Clone();
    }
}
