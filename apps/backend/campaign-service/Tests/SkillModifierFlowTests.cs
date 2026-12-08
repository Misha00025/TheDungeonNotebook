using System.Text.Json;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Sheets;
using FieldValueType = Tdn.Campaigns.Sheets.ValueType;

namespace CampaignService.Tests;

public class SkillModifierFlowTests
{
    private static readonly Subject Admin = new(SubjectType.Admin, 9);

    [Fact]
    public async Task ActivatingAndDeactivatingSkillAppliesAndRemovesItsModifierFromComputedSheet()
    {
        var fixture = CharacterCatalogTestFixture<SkillCatalog>.Create();
        var catalog = new CatalogService<SkillCatalog>(
            new Tdn.Campaigns.Campaigns.CampaignService(fixture.Sheets.Campaigns),
            fixture.CatalogStore,
            fixture.Sheets.Content,
            fixture.Store,
            fixture.Sheets.Operations,
            fixture.Sheets.Resources,
            fixture.Sheets.Sheets);
        var skills = new CharacterCatalogService<SkillCatalog>(
            fixture.Sheets.Sheets,
            catalog,
            fixture.CatalogStore,
            fixture.Store,
            fixture.Sheets.Content,
            fixture.Sheets.Operations);
        var template = await fixture.Sheets.Sheets.UpdateTemplateContentAsync(Admin, 7,
            new TemplateContentUpdateRequest
            {
                ExpectedRevision = 0,
                Description = string.Empty,
                BaseFields = [BaseInput("score", 2)]
            }, default);
        var target = template.Data.BaseFields.Single();
        var character = await SheetServiceTests.CreateCharacter(fixture.Sheets,
            new CharacterCreateRequest { RequestId = Guid.NewGuid(), Name = "Character" });
        var formula = await SheetServiceTests.CreateFormulaService(fixture.Sheets).CreateAsync(Admin, 7,
            new FormulaCreateRequest
            {
                RequestId = Guid.NewGuid(),
                Name = "Modifier",
                Expression = "3",
                Parameters = []
            }, default);
        var definition = await catalog.CreateAsync(Admin, 7, new CatalogCreateRequest
        {
            RequestId = Guid.NewGuid(),
            Name = "Switchable skill",
            IsHidden = false,
            QuantityUnit = null,
            AllowNegative = false,
            Description = string.Empty,
            Attributes = [],
            SkillActivation = new SkillActivation(true,
            [
                new SkillActivationModifier(
                    new FieldReference(FieldSourceKind.Base, target.Id),
                    SkillModifierOperation.Add,
                    formula.Id,
                    new Dictionary<string, FieldReference>())
            ])
        }, default);
        var added = await skills.AddAsync(Admin, 7, character.Id, new CharacterCatalogAddRequest
        {
            RequestId = Guid.NewGuid(),
            CatalogEntryId = definition.Entry.Id,
            Attributes = []
        }, default);
        var skillEntryId = added.Result.Entry.Record.Id;
        var provider = new SkillAppliedModifierProvider(fixture.Store, fixture.Sheets.Content);
        var computed = new ComputedSheetService(
            fixture.Sheets.Resources, fixture.Sheets.Content, fixture.Sheets.Sheets, [provider]);

        var activated = await skills.SetSkillActiveAsync(Admin, 7, character.Id,
            new SetSkillActiveRequest
            {
                Command = "SetSkillActive",
                SkillEntryId = skillEntryId,
                Active = true,
                ExpectedContentRevision = added.Result.Entry.LocalContentRevision
            }, default);
        var activeSheet = await computed.GetAsync(Admin, 7, character.Id, default);
        Assert.Equal(5, Assert.Single(activeSheet.BaseFields).EffectiveValue.GetInt64());

        await skills.SetSkillActiveAsync(Admin, 7, character.Id,
            new SetSkillActiveRequest
            {
                Command = "SetSkillActive",
                SkillEntryId = skillEntryId,
                Active = false,
                ExpectedContentRevision = activated.LocalContentRevision
            }, default);
        var inactiveSheet = await computed.GetAsync(Admin, 7, character.Id, default);
        Assert.Equal(2, Assert.Single(inactiveSheet.BaseFields).EffectiveValue.GetInt64());
    }

    private static BaseFieldInput BaseInput(string key, long value)
    {
        using var document = JsonDocument.Parse(value.ToString(System.Globalization.CultureInfo.InvariantCulture));
        return new BaseFieldInput
        {
            Key = key,
            Title = key,
            Description = string.Empty,
            ValueType = FieldValueType.Integer,
            Value = document.RootElement.Clone(),
            Options = []
        };
    }
}
