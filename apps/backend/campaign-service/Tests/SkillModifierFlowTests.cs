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
        using var score = JsonDocument.Parse("2");
        await fixture.Sheets.Templates.PutDataAsync(Admin, 7,
            new TemplateDataChange([new BaseDefinition("score", "score", string.Empty, FieldValueType.Integer, score.RootElement.Clone(), [])], []), default);
        var character = await fixture.AddCharacterAsync();
        var formula = await fixture.Sheets.Formulas.CreateAsync(Admin, 7, "Modifier", new FormulaContent("3", []), default);
        var definition = await fixture.Catalog.CreateAsync(Admin, 7, new CatalogCreateRequest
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
                    new FieldSource(FieldSourceKind.Base, "score"),
                    SkillModifierOperation.Add,
                    formula.Metadata.Id,
                    new Dictionary<string, FieldSource>())
            ])
        }, default);
        var added = await fixture.Service.AddAsync(Admin, 7, character, new CharacterCatalogAddRequest
        {
            RequestId = Guid.NewGuid(),
            CatalogEntryId = definition.Entry.Id,
            Attributes = []
        }, default);
        var skillEntryId = added.Result.Entry.Record.Id;
        var computed = new SheetReadService(fixture.Sheets.CharacterAccess, fixture.Sheets.CreatureAccess,
            fixture.Sheets.Data, fixture.Sheets.Data,
            new ComputedSheetService(fixture.Sheets.FormulaReader, new SkillAppliedModifierProvider(fixture.Store, fixture.Sheets.Content)));

        var activated = await fixture.Service.SetSkillActiveAsync(Admin, 7, character,
            new SetSkillActiveRequest
            {
                Command = "SetSkillActive",
                SkillEntryId = skillEntryId,
                Active = true,
                ExpectedContentRevision = added.Result.Entry.LocalContentRevision
            }, default);
        var activeSheet = await computed.GetComputedAsync(Admin, 7, character, default);
        Assert.Equal(5, Assert.Single(activeSheet.BaseFields).EffectiveValue.GetInt64());

        await fixture.Service.SetSkillActiveAsync(Admin, 7, character,
            new SetSkillActiveRequest
            {
                Command = "SetSkillActive",
                SkillEntryId = skillEntryId,
                Active = false,
                ExpectedContentRevision = activated.LocalContentRevision
            }, default);
        var inactiveSheet = await computed.GetComputedAsync(Admin, 7, character, default);
        Assert.Equal(2, Assert.Single(inactiveSheet.BaseFields).EffectiveValue.GetInt64());
    }
}
