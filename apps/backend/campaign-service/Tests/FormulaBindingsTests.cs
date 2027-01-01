using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Http;
using Tdn.Campaigns.Sheets;

namespace CampaignService.Tests;

public class FormulaBindingsTests
{
    private static readonly Subject Admin = new(SubjectType.Admin, 9);
    private static readonly JsonSerializerOptions JsonOptions = CreateJsonOptions();

    [Fact]
    public async Task TemplateFormulaCalculatesFromBindingsToBaseFields()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var formula = await CreateFormula(fixture, "value * strength", ["value", "strength"]);
        var fields = new[]
        {
            Base("value", 2),
            Base("strength", 3)
        };
        var virtualField = new VirtualDefinition("damage", "Damage", "", NumericResultType.Integer, formula.Metadata.Id,
            new(StringComparer.Ordinal)
            {
                ["value"] = new(FieldSourceKind.Base, "value"),
                ["strength"] = new(FieldSourceKind.Base, "strength")
            });
        var saved = await fixture.Templates.PutDataAsync(Admin, 7, new TemplateDataChange(fields, [virtualField]), default);
        var character = await SheetServiceTests.CreateCharacter(fixture, new CharacterCreate("Character", null, null));

        var computed = await fixture.Reads.GetComputedAsync(Admin, 7, character.Id, default);

        Assert.Equal(6L, Assert.Single(computed.VirtualFields).Value);
        Assert.Equal("value", saved.BaseFields[0].Key);
        Assert.Equal("strength", saved.BaseFields[1].Key);
        Assert.Equal(virtualField.Bindings, Assert.Single(saved.VirtualFields).Bindings);
        Assert.DoesNotContain("parentBaseFieldId", JsonSerializer.Serialize(saved, JsonOptions), StringComparison.Ordinal);
        Assert.DoesNotContain("parentVirtualFieldId", JsonSerializer.Serialize(saved, JsonOptions), StringComparison.Ordinal);
        var read = (await fixture.Templates.GetAsync(Admin, 7, default)).Data;
        var serializedRead = JsonSerializer.Serialize(read.VirtualFields, JsonOptions);
        Assert.DoesNotContain("parentBaseFieldId", serializedRead, StringComparison.Ordinal);
        Assert.DoesNotContain("parentVirtualFieldId", serializedRead, StringComparison.Ordinal);
    }

    [Fact]
    public async Task TemplateFormulaCalculatesWithConstantBinding()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var formula = await CreateFormula(fixture, "A * B", ["A", "B"]);
        var saved = await fixture.Templates.PutDataAsync(Admin, 7, new TemplateDataChange([Base("value", 3)],
            [new VirtualDefinition("computed", "Computed", "", NumericResultType.Integer, formula.Metadata.Id,
                new(StringComparer.Ordinal) { ["A"] = new(FieldSourceKind.Base, "value"), ["B"] = new(FieldSourceKind.Constant, Value: 4) })]), default);
        var character = await SheetServiceTests.CreateCharacter(fixture, new CharacterCreate("Character", null, null));

        var computed = await fixture.Reads.GetComputedAsync(Admin, 7, character.Id, default);

        Assert.Equal(12L, Assert.Single(computed.VirtualFields).Value);
        using var savedJson = JsonDocument.Parse(JsonSerializer.Serialize(saved, JsonOptions));
        var constant = savedJson.RootElement.GetProperty("virtualFields")[0].GetProperty("bindings").GetProperty("B");
        Assert.Equal("Constant", constant.GetProperty("kind").GetString());
        Assert.Equal(4, constant.GetProperty("value").GetDouble());
        Assert.False(constant.TryGetProperty("fieldId", out _));
        Assert.False(constant.TryGetProperty("fieldKey", out _));
    }

    [Theory]
    [InlineData("parent")]
    [InlineData("value")]
    public async Task ServiceAcceptsAnyDeclaredBindingName(string name)
    {
        var fixture = SheetServiceTests.CreateFixture();
        var formula = await CreateFormula(fixture, $"{name} * 2", [name]);
        var saved = await fixture.Templates.PutDataAsync(Admin, 7, new TemplateDataChange([Base("base", 2)],
            [new VirtualDefinition("computed", "Computed", "", NumericResultType.Integer, formula.Metadata.Id,
                new(StringComparer.Ordinal) { [name] = new(FieldSourceKind.Base, "base") })]), default);
        var character = await SheetServiceTests.CreateCharacter(fixture, new CharacterCreate("Character", null, null));
        Assert.Equal(new FieldSource(FieldSourceKind.Base, "base"), Assert.Single(saved.VirtualFields).Bindings[name]);
        Assert.Equal(4L, Assert.Single((await fixture.Reads.GetComputedAsync(Admin, 7, character.Id, default)).VirtualFields).Value);
    }

    [Fact]
    public async Task MissingServiceBindingFailsBeforeDataWrite()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var formula = await CreateFormula(fixture, "parent + 1", ["parent"]);
        var before = fixture.Data.GetTemplate(7);
        var writes = fixture.Data.Writes;

        var failure = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Templates.PutDataAsync(Admin, 7,
            new TemplateDataChange([], [new VirtualDefinition("missing", "Missing", "", NumericResultType.Integer, formula.Metadata.Id, new())]), default));

        Assert.Equal(ApplicationFailureCategory.InvalidInput, failure.Category);
        Assert.Equal("invalid_binding", failure.Code);
        Assert.Equal(before, fixture.Data.GetTemplate(7));
        Assert.Equal(writes, fixture.Data.Writes);
    }

    [Fact]
    public async Task ChangingSharedFormulaKeepsBindingsAndChangesComputedResult()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var formula = await CreateFormula(fixture, "parent + 1", ["parent"]);
        var bindings = new Dictionary<string, FieldSource>(StringComparer.Ordinal) { ["parent"] = new(FieldSourceKind.Base, "base") };
        var field = new VirtualDefinition("computed", "Computed", "", NumericResultType.Integer, formula.Metadata.Id, bindings);
        await fixture.Templates.PutDataAsync(Admin, 7, new TemplateDataChange([Base("base", 2)], [field]), default);
        var character = await SheetServiceTests.CreateCharacter(fixture, new CharacterCreate("Character", null, null));

        await fixture.Formulas.PutDataAsync(Admin, 7, formula.Metadata.Id, new FormulaDataChange("parent * 3", ["parent"]), default);

        Assert.Equal(6L, Assert.Single((await fixture.Reads.GetComputedAsync(Admin, 7, character.Id, default)).VirtualFields).Value);
        Assert.Equal(bindings, Assert.Single(fixture.Data.GetTemplate(7).VirtualFields).Bindings);
    }

    [Fact]
    public async Task RemovingFieldAndDeletingFormulaPreservesUnrelatedFormulaAndTemplateField()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var target = await CreateFormula(fixture, "1", []);
        var unrelated = await CreateFormula(fixture, "2", []);
        await fixture.Templates.PutDataAsync(Admin, 7, new TemplateDataChange([], [
            Virtual("target", target.Metadata.Id), Virtual("keep-template", unrelated.Metadata.Id)]), default);

        await fixture.Templates.PatchDataAsync(Admin, 7, new TemplateDataChange(null, [Virtual("keep-template", unrelated.Metadata.Id)]), default);
        await fixture.Formulas.DeleteAsync(Admin, 7, target.Metadata.Id, default);

        Assert.Null(await fixture.Resources.GetFormulaMetadataAsync(7, target.Metadata.Id, default));
        Assert.False(fixture.Data.Formulas.ContainsKey(target.Metadata.Id));
        Assert.NotNull(await fixture.Resources.GetFormulaMetadataAsync(7, unrelated.Metadata.Id, default));
        Assert.True(fixture.Data.Formulas.ContainsKey(unrelated.Metadata.Id));
        Assert.Equal("keep-template", Assert.Single(fixture.Data.GetTemplate(7).VirtualFields).Key);
    }

    [Fact]
    public async Task ChangedFormulaWithoutRequiredBindingIsRejectedAndPreservesSavedField()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var existing = await CreateFormula(fixture, "1", ["parent"]);
        var other = await CreateFormula(fixture, "parent + 1", ["parent"]);
        var old = Virtual("computed", existing.Metadata.Id);
        await fixture.Templates.PutDataAsync(Admin, 7, new TemplateDataChange([], [old]), default);
        var writes = fixture.Data.Writes;

        var failure = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Templates.PatchDataAsync(Admin, 7,
            new TemplateDataChange(null, [Virtual("computed", other.Metadata.Id)]), default));

        Assert.Equal(ApplicationFailureCategory.InvalidInput, failure.Category);
        Assert.Equal("invalid_binding", failure.Code);
        Assert.Equal(writes, fixture.Data.Writes);
        var saved = Assert.Single(fixture.Data.GetTemplate(7).VirtualFields);
        Assert.Equal(old.Key, saved.Key);
        Assert.Equal(old.FormulaId, saved.FormulaId);
        Assert.Empty(saved.Bindings);
    }

    [Theory]
    [InlineData("parentBaseFieldId")]
    [InlineData("parentVirtualFieldId")]
    public async Task TemplateControllerRejectsRemovedParentProperties(string property)
    {
        var fixture = SheetServiceTests.CreateFixture();
        var formula = await CreateFormula(fixture, "1", []);
        var controller = new TemplatesController(fixture.Templates)
        {
            ControllerContext = new ControllerContext { HttpContext = AdminContext() }
        };
        var field = $"{{\"key\":\"x\",\"title\":\"X\",\"description\":\"\",\"resultType\":\"Integer\",\"formulaId\":\"{formula.Metadata.Id}\",\"bindings\":{{}},\"{property}\":null}}";
        using var putBody = JsonDocument.Parse($"{{\"baseFields\":[],\"virtualFields\":[{field}]}}");
        using var patchBody = JsonDocument.Parse($"{{\"virtualFields\":[{field}]}}");

        var putFailure = await Assert.ThrowsAsync<CampaignApiInputException>(() => controller.PutData(7, putBody.RootElement, default));
        var patchFailure = await Assert.ThrowsAsync<CampaignApiInputException>(() => controller.PatchData(7, patchBody.RootElement, default));

        Assert.Equal("invalid_request", putFailure.Code);
        Assert.Equal("invalid_request", patchFailure.Code);
    }

    [Fact]
    public void BindingPropertiesAndFieldSourceJsonUseCurrentKeyContract()
    {
        const string json = """{"key":"x","title":"X","description":"","resultType":"Integer","formulaId":"00000000-0000-0000-0000-000000000001","bindings":{"parent":{"kind":"Base","fieldKey":"strength"}}}""";
        var field = JsonSerializer.Deserialize<VirtualDefinition>(json, JsonOptions)!;
        Assert.Equal(new FieldSource(FieldSourceKind.Base, "strength"), field.Bindings["parent"]);
        var serialized = JsonSerializer.Serialize(field, JsonOptions);
        Assert.Contains("\"parent\":{\"kind\":\"Base\",\"fieldKey\":\"strength\"}", serialized, StringComparison.Ordinal);
        Assert.DoesNotContain("parentBaseFieldId", serialized, StringComparison.Ordinal);
        Assert.DoesNotContain("parentVirtualFieldId", serialized, StringComparison.Ordinal);
        Assert.Equal(new[] { "bindings", "description", "formulaId", "key", "resultType", "title" },
            typeof(VirtualDefinition).GetProperties().Select(x => char.ToLowerInvariant(x.Name[0]) + x.Name[1..])
                .Order(StringComparer.Ordinal).ToArray());
    }

    private static async Task<FormulaResult> CreateFormula(SheetServiceTests.Fixture fixture, string expression, string[] parameters) =>
        await fixture.Formulas.CreateAsync(Admin, 7, "Formula", new FormulaContent(expression, parameters), default);

    private static BaseDefinition Base(string key, long value) =>
        new(key, key, "", Tdn.Campaigns.Sheets.ValueType.Integer, JsonSerializer.SerializeToElement(value), []);

    private static VirtualDefinition Virtual(string key, Guid formulaId) =>
        new(key, key, "", NumericResultType.Integer, formulaId, new(StringComparer.Ordinal));

    private static JsonSerializerOptions CreateJsonOptions()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        options.Converters.Add(new JsonStringEnumConverter());
        options.Converters.Add(new FieldSourceJsonConverter());
        return options;
    }

    private static DefaultHttpContext AdminContext()
    {
        var context = new DefaultHttpContext();
        context.Request.Headers["X-Subject"] = """{"type":"Admin","id":9}""";
        return context;
    }
}
