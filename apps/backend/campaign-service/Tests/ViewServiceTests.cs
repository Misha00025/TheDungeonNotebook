using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using MongoDB.Bson;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Http;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Views;
using FieldValueType = Tdn.Campaigns.Sheets.ValueType;

namespace CampaignService.Tests;

public class ViewServiceTests
{
    private static readonly Subject Admin = new(SubjectType.Admin, 9);

    [Fact]
    public async Task PutDataUsesStrictLayoutJsonAndPreservesOpaqueNativeParams()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var id = (await fixture.Views.CreateAsync(Admin, 7, "Nested", default)).Metadata.Id;
        var controller = new ViewsController(fixture.Views)
        {
            ControllerContext = new ControllerContext { HttpContext = AdminContext() }
        };
        const string input = """
            {"roots":[{"kind":"layout","nodeKey":"root","title":"Root","params":{"unknown":{"nested":[1,null,"text"]},"format":"format-with-unknown-%q syntax","flag":false},"children":[{"kind":"layout","nodeKey":"child","title":"Child","params":{"array":[true,null,"x"],"number":1234567890123456789,"fieldKey":"missing","guidLike":"a1b2c3d4-e5f6-4789-8abc-def012345678","format":"$1 (${2:s})"},"children":[{"kind":"layout","nodeKey":"nested","title":"Nested","params":null,"children":[]}]},{"kind":"layout","nodeKey":"last","title":"Last","params":"opaque","children":[]}]}]}
            """;

        using var document = JsonDocument.Parse(input);
        Assert.IsType<OkObjectResult>(await controller.PutData(7, id.ToString("D"), document.RootElement, default));
        var saved = await fixture.Views.GetAsync(Admin, 7, id, default);
        var root = Assert.Single(saved.Data.Roots);
        Assert.Equal("root", root.NodeKey);
        Assert.Equal("Root", root.Title);
        Assert.Equal(JsonValueKind.Array, root.Params.GetProperty("unknown").GetProperty("nested").ValueKind);
        Assert.Equal("format-with-unknown-%q syntax", root.Params.GetProperty("format").GetString());
        Assert.Equal(new[] { "child", "last" }, root.Children.Select(x => x.NodeKey));
        var child = root.Children[0];
        Assert.Equal("Child", child.Title);
        Assert.Equal("1234567890123456789", child.Params.GetProperty("number").GetRawText());
        Assert.Equal("missing", child.Params.GetProperty("fieldKey").GetString());
        Assert.Equal("a1b2c3d4-e5f6-4789-8abc-def012345678", child.Params.GetProperty("guidLike").GetString());
        Assert.Equal("$1 (${2:s})", child.Params.GetProperty("format").GetString());
        Assert.Equal(JsonValueKind.Null, child.Params.GetProperty("array").EnumerateArray().ElementAt(1).ValueKind);
        var nested = Assert.Single(child.Children);
        Assert.Equal("nested", nested.NodeKey);
        Assert.Equal("Nested", nested.Title);
        Assert.Equal(JsonValueKind.Null, nested.Params.ValueKind);

        var json = JsonSerializer.Serialize(saved.Data);
        var roundTrip = JsonSerializer.Deserialize<ViewData>(json)!;
        Assert.Equal(json, JsonSerializer.Serialize(roundTrip));
        var bson = BsonDocument.Parse(json);
        Assert.Equal(1234567890123456789L,
            bson["Roots"].AsBsonArray[0]["Children"].AsBsonArray[0]["Params"].AsBsonDocument["number"].AsInt64);
        Assert.False(bson["Roots"].AsBsonArray[0]["Params"].AsBsonDocument["flag"].AsBoolean);
        var bsonRoundTrip = JsonSerializer.Deserialize<ViewData>(
            bson.ToJson(new MongoDB.Bson.IO.JsonWriterSettings
            {
                OutputMode = MongoDB.Bson.IO.JsonOutputMode.RelaxedExtendedJson
            }))!;
        Assert.Equal("1234567890123456789",
            bsonRoundTrip.Roots[0].Children[0].Params.GetProperty("number").GetRawText());

        foreach (var invalid in new[]
                 {
                     """{"roots":[{"nodeKey":"x","title":"x","params":null,"children":[]}]}""",
                     """{"roots":[{"kind":"widget","nodeKey":"x","title":"x","params":null,"children":[]}]}""",
                     """{"roots":[{"kind":"layout","nodeKey":"x","title":"x","params":null,"children":[],"sources":[],"format":"x"}]}"""
                 })
        {
            using var invalidDocument = JsonDocument.Parse(invalid);
            var failure = await Assert.ThrowsAsync<CampaignApiInputException>(() =>
                controller.PutData(7, id.ToString("D"), invalidDocument.RootElement, default));
            Assert.Equal(invalid.Contains("\"widget\"", StringComparison.Ordinal) ? "invalid_view" : "invalid_request", failure.Code);
        }
    }

    [Fact]
    public async Task SameNameCreatesIndependentMetadataAndDataIsOnlyWrittenByPut()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var first = await fixture.Views.CreateAsync(Admin, 7, "Same", default);
        var second = await fixture.Views.CreateAsync(Admin, 7, "Same", default);

        Assert.NotEqual(Guid.Empty, first.Metadata.Id);
        Assert.NotEqual(Guid.Empty, second.Metadata.Id);
        Assert.NotEqual(first.Metadata.Id, second.Metadata.Id);
        Assert.Equal(2, fixture.Resources.Views.Count);
        Assert.Empty(first.Data.Roots);
        Assert.Empty(second.Data.Roots);
        Assert.Empty(fixture.Data.Views);

        var roots = new[]
        {
            new Layout("root", "Root", Json("""{"number":1234567890123456789,"nested":{"ok":true,"items":[null,{"child":"x"}]}}"""),
                [new Layout("child", "Child", Json("""[1,false,null]"""), [])])
        };
        await fixture.Views.PutDataAsync(Admin, 7, first.Metadata.Id, new ViewData(roots), default);

        var firstData = await fixture.Views.GetAsync(Admin, 7, first.Metadata.Id, default);
        var secondData = await fixture.Views.GetAsync(Admin, 7, second.Metadata.Id, default);
        Assert.Equal("""{"number":1234567890123456789,"nested":{"ok":true,"items":[null,{"child":"x"}]}}""",
            firstData.Data.Roots[0].Params.GetRawText());
        Assert.Equal("1234567890123456789", firstData.Data.Roots[0].Params.GetProperty("number").GetRawText());
        Assert.Equal("child", firstData.Data.Roots[0].Children[0].NodeKey);
        Assert.Equal("[1,false,null]", firstData.Data.Roots[0].Children[0].Params.GetRawText());
        Assert.Empty(secondData.Data.Roots);
        Assert.False(fixture.Data.Views.ContainsKey(second.Metadata.Id));
    }

    [Fact]
    public async Task OpaqueParamsAreNotResolvedAndDuplicateNodeKeysAreRejectedWithoutWriting()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var view = await fixture.Views.CreateAsync(Admin, 7, "Opaque", default);
        var data = new ViewData(
        [
            new Layout("root", "Root", Json("""{"fieldKey":"missing","foreignFieldKey":"outside","nested":{"fieldKey":"also-missing"}}"""), [])
        ]);
        await fixture.Views.PutDataAsync(Admin, 7, view.Metadata.Id, data, default);
        var writes = fixture.Data.Writes;
        var reads = fixture.Data.Reads;

        var read = await fixture.Views.GetAsync(Admin, 7, view.Metadata.Id, default);

        Assert.Equal("""{"fieldKey":"missing","foreignFieldKey":"outside","nested":{"fieldKey":"also-missing"}}""",
            read.Data.Roots.Single().Params.GetRawText());
        Assert.Equal(reads + 1, fixture.Data.Reads);
        Assert.Equal(writes, fixture.Data.Writes);
        var invalid = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Views.PutDataAsync(
            Admin, 7, view.Metadata.Id,
            new ViewData([new Layout("same", "one", Json("{}"), []), new Layout("same", "two", Json("{}"), [])]),
            default));
        Assert.Equal(ApplicationFailureCategory.InvalidInput, invalid.Category);
        Assert.Equal("invalid_view", invalid.Code);
        Assert.Equal(writes, fixture.Data.Writes);
    }

    [Fact]
    public async Task UnknownSqlCreateOutcomeIsPropagatedWithoutPreparingDataOrRetrying()
    {
        var fixture = SheetServiceTests.CreateFixture();
        fixture.Resources.ViewCreateFailure = new CampaignStoreException(writeOutcomeUnknown: true);

        var unknown = await Assert.ThrowsAsync<CampaignStoreException>(() =>
            fixture.Views.CreateAsync(Admin, 7, "Uncertain", default));

        Assert.True(unknown.WriteOutcomeUnknown);
        Assert.Equal(1, fixture.Resources.ViewCreates);
        Assert.Empty(fixture.Resources.Views);
        Assert.Empty(fixture.Data.Views);
        Assert.Equal(0, fixture.Data.Writes);
    }

    [Fact]
    public async Task MetadataRenameDoesNotWriteDataAndPutDataReplacesRootsWithoutCas()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var view = await fixture.Views.CreateAsync(Admin, 7, "Original", default);
        var data = new ViewData([new Layout("root", "Root", Json("""{"version":1}"""), [])]);
        await fixture.Views.PutDataAsync(Admin, 7, view.Metadata.Id, data, default);
        var writes = fixture.Data.Writes;

        var renamed = await fixture.Views.PutMetadataAsync(Admin, 7, view.Metadata.Id, "Renamed", default);
        Assert.Equal("Renamed", renamed.Name);
        Assert.Equal(writes, fixture.Data.Writes);

        var replacement = new ViewData([new Layout("next", "Next", Json("""{"version":2}"""), [])]);
        await fixture.Views.PutDataAsync(Admin, 7, view.Metadata.Id, replacement, default);
        await fixture.Views.PutDataAsync(Admin, 7, view.Metadata.Id, ViewData.Empty, default);
        var final = await fixture.Views.GetAsync(Admin, 7, view.Metadata.Id, default);
        Assert.Empty(final.Data.Roots);
        Assert.Equal("Renamed", final.Metadata.Name);
    }

    [Fact]
    public async Task CharactersUseSharedTemplateValuesWithoutViewProjection()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var template = await fixture.Templates.PutDataAsync(Admin, 7,
            new TemplateDataChange(
                [new BaseDefinition("value", "Value", "", FieldValueType.Integer, Json("1"), [])], []), default);
        var first = await SheetServiceTests.CreateCharacter(fixture, new CharacterCreate("First", null, null));
        var second = await SheetServiceTests.CreateCharacter(fixture, new CharacterCreate("Second", null, null));
        await fixture.Editing.PatchFieldsAsync(Admin, 7, SheetOwner.Character, first.Id,
            [new FieldChange("value", Json("99"))], default);
        var view = await fixture.Views.CreateAsync(Admin, 7, "Shared", default);
        await fixture.Views.PutDataAsync(Admin, 7, view.Metadata.Id,
            new ViewData([new Layout("root", "Root", Json("""{"fieldKey":"value"}"""), [])]), default);

        var fieldKey = (await fixture.Views.GetAsync(Admin, 7, view.Metadata.Id, default))
            .Data.Roots.Single().Params.GetProperty("fieldKey").GetString();
        Assert.Equal("value", fieldKey);
        Assert.Equal(99L, (await fixture.Reads.GetRawAsync(Admin, 7, first.Id, default))
            .BaseFields.Single(field => field.Key == fieldKey).EffectiveValue.GetInt64());
        Assert.Equal(1L, (await fixture.Reads.GetRawAsync(Admin, 7, second.Id, default))
            .BaseFields.Single(field => field.Key == fieldKey).EffectiveValue.GetInt64());
        Assert.Single(template.BaseFields);
    }

    [Fact]
    public async Task RemovedTemplateVirtualFieldDisappearsFromComputedSheetAndViewKeepsOpaqueReference()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var formula = await fixture.Formulas.CreateAsync(Admin, 7, "Value", new FormulaContent("7", []), default);
        var virtualField = new VirtualDefinition("shared", "Shared", "", NumericResultType.Integer, formula.Metadata.Id, new());
        await fixture.Templates.PutDataAsync(Admin, 7,
            new TemplateDataChange([], [virtualField]), default);
        var character = await SheetServiceTests.CreateCharacter(fixture, new CharacterCreate("Character", null, null));
        var view = await fixture.Views.CreateAsync(Admin, 7, "Reference", default);
        var data = new ViewData([new Layout("root", "Root", Json("""{"fieldKey":"shared"}"""), [])]);
        await fixture.Views.PutDataAsync(Admin, 7, view.Metadata.Id, data, default);
        var layout = (await fixture.Views.GetAsync(Admin, 7, view.Metadata.Id, default)).Data.Roots.Single();
        var fieldKey = layout.Params.GetProperty("fieldKey").GetString();
        Assert.Equal("shared", fieldKey);
        Assert.Single((await fixture.Reads.GetComputedAsync(Admin, 7, character.Id, default)).VirtualFields);

        await fixture.Templates.PutDataAsync(Admin, 7, new TemplateDataChange([], []), default);

        Assert.Empty((await fixture.Reads.GetComputedAsync(Admin, 7, character.Id, default)).VirtualFields);
        var retained = (await fixture.Views.GetAsync(Admin, 7, view.Metadata.Id, default)).Data.Roots.Single();
        Assert.Equal("""{"fieldKey":"shared"}""", retained.Params.GetRawText());
    }

    [Fact]
    public async Task MemberCanReadViewButNotUnassignedCharacterAndCrossCampaignViewIsNotFound()
    {
        var fixture = SheetServiceTests.CreateFixture();
        fixture.Campaigns.SeedCampaign(8);
        var view = await fixture.Views.CreateAsync(Admin, 7, "Readable", default);
        var character = await SheetServiceTests.CreateCharacter(fixture, new CharacterCreate("Unassigned", null, null));
        var member = new Subject(SubjectType.User, 200);

        Assert.Single((await fixture.Views.ListAsync(member, 7, new NamedListQuery(), default)).Items);
        Assert.Equal(view.Metadata.Id, (await fixture.Views.GetAsync(member, 7, view.Metadata.Id, default)).Metadata.Id);
        var forbidden = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Reads.GetRawAsync(member, 7, character.Id, default));
        Assert.Equal(ApplicationFailureCategory.Forbidden, forbidden.Category);
        Assert.Equal("forbidden", forbidden.Code);
        var missing = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Views.GetAsync(Admin, 8, view.Metadata.Id, default));
        Assert.Equal(ApplicationFailureCategory.NotFound, missing.Category);
        Assert.Equal("not_found", missing.Code);
    }

    [Fact]
    public async Task AssignedViewCannotBeDeletedUntilOnlyItsDefaultIsRemoved()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var selected = await fixture.Views.CreateAsync(Admin, 7, "Selected", default);
        var other = await fixture.Views.CreateAsync(Admin, 7, "Other", default);
        var selectedData = new ViewData([new Layout("selected-root", "Selected root", Json("""{"opaque":true}"""), [])]);
        var otherData = new ViewData([new Layout("other-root", "Other root", Json("null"), [])]);
        await fixture.Views.PutDataAsync(Admin, 7, selected.Metadata.Id, selectedData, default);
        await fixture.Views.PutDataAsync(Admin, 7, other.Metadata.Id, otherData, default);
        var parameters = new Dictionary<string, JsonElement>
        {
            ["selected"] = Json("""{"density":"compact"}"""),
            ["other"] = Json("null")
        };
        var defaults = new Dictionary<string, Guid>
        {
            ["selected"] = selected.Metadata.Id,
            ["other"] = other.Metadata.Id
        };
        await fixture.Presentation.PutAsync(Admin, 7, new PresentationSettings(defaults, parameters), default);

        var assigned = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Views.DeleteAsync(Admin, 7, selected.Metadata.Id, default));
        Assert.Equal(ApplicationFailureCategory.Conflict, assigned.Category);
        Assert.Equal("view_in_use", assigned.Code);
        Assert.Equal(selected.Metadata, await fixture.Resources.GetViewMetadataAsync(7, selected.Metadata.Id, default));
        Assert.Equal(selectedData, fixture.Data.Views[selected.Metadata.Id]);
        var stillAssigned = await fixture.Presentation.GetAsync(Admin, 7, default);
        Assert.Equal(selected.Metadata.Id, stillAssigned.Defaults["selected"]);
        Assert.Equal(other.Metadata.Id, stillAssigned.Defaults["other"]);
        Assert.Equal("""{"density":"compact"}""", stillAssigned.ContextParams["selected"].GetRawText());
        Assert.Equal("null", stillAssigned.ContextParams["other"].GetRawText());

        await fixture.Presentation.PutAsync(Admin, 7,
            new PresentationSettings(new Dictionary<string, Guid> { ["other"] = other.Metadata.Id }, parameters), default);
        await fixture.Views.DeleteAsync(Admin, 7, selected.Metadata.Id, default);

        Assert.Null(await fixture.Resources.GetViewMetadataAsync(7, selected.Metadata.Id, default));
        Assert.False(fixture.Data.Views.ContainsKey(selected.Metadata.Id));
        Assert.Equal(other.Metadata, await fixture.Resources.GetViewMetadataAsync(7, other.Metadata.Id, default));
        Assert.Equal(otherData, fixture.Data.Views[other.Metadata.Id]);
        var remaining = await fixture.Presentation.GetAsync(Admin, 7, default);
        Assert.Equal(new Dictionary<string, Guid> { ["other"] = other.Metadata.Id }, remaining.Defaults);
        Assert.Equal(parameters["selected"].GetRawText(), remaining.ContextParams["selected"].GetRawText());
        Assert.Equal(parameters["other"].GetRawText(), remaining.ContextParams["other"].GetRawText());
        Assert.DoesNotContain("DeletingViewIds", JsonSerializer.Serialize(remaining));
    }

    [Fact]
    public async Task PresentationPatchUnassignsViewAndMergesOnlyAddressedContextParameters()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var selected = await fixture.Views.CreateAsync(Admin, 7, "Selected", default);
        var other = await fixture.Views.CreateAsync(Admin, 7, "Other", default);
        await fixture.Presentation.PutAsync(Admin, 7, new PresentationSettings(
            new Dictionary<string, Guid>
            {
                ["character/main"] = selected.Metadata.Id,
                ["other"] = other.Metadata.Id
            },
            new Dictionary<string, JsonElement>
            {
                ["character/main"] = Json("""{"density":"compact"}"""),
                ["other"] = Json("""{"panel":{"keep":1,"drop":true,"order":[1,2]},"title":"Stats"}""")
            }), default);
        var controller = new PresentationController(fixture.Presentation)
        {
            ControllerContext = new ControllerContext { HttpContext = AdminContext() }
        };
        using var patch = JsonDocument.Parse(
            """{"defaults":{"character/main":null},"contextParams":{"other":{"panel":{"drop":null,"order":[0,null]}}}}""");

        Assert.IsType<OkObjectResult>(await controller.Patch(7, patch.RootElement, default));
        await fixture.Views.DeleteAsync(Admin, 7, selected.Metadata.Id, default);

        var remaining = await fixture.Presentation.GetAsync(Admin, 7, default);
        Assert.Equal(new Dictionary<string, Guid> { ["other"] = other.Metadata.Id }, remaining.Defaults);
        Assert.True(JsonElement.DeepEquals(
            Json("""{"density":"compact"}"""), remaining.ContextParams["character/main"]));
        Assert.True(JsonElement.DeepEquals(
            Json("""{"panel":{"keep":1,"order":[0,null]},"title":"Stats"}"""),
            remaining.ContextParams["other"]));
    }

    private static DefaultHttpContext AdminContext()
    {
        var context = new DefaultHttpContext();
        context.Request.Headers["X-Subject"] = """{"type":"Admin","id":9}""";
        return context;
    }

    private static JsonElement Json(string json)
    {
        using var document = JsonDocument.Parse(json);
        return document.RootElement.Clone();
    }
}
