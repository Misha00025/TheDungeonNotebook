using System.Text;
using System.Text.Json;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Sheets;

namespace CampaignService.Tests;

public sealed class BestiaryAuthoringTests
{
    [Fact]
    public async Task AdminAuthorsCreaturePageAndExplicitFieldThroughSharedSheetServices()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var admin = new Subject(SubjectType.Admin, 9);
        await fixture.Templates.PutDataAsync(admin, 7,
            new TemplateDataChange([new BaseDefinition("strength", "Strength", string.Empty,
                Tdn.Campaigns.Sheets.ValueType.Integer, Json("8"), [])], []), default);
        var creature = await fixture.Creatures.CreateAsync(admin, 7, new CreatureCreate("Cave Troll", null), default);
        const string markdown = "# Cave Troll\n\nA stone-skinned guardian.";
        var originalPage = Encoding.UTF8.GetBytes(markdown);
        await fixture.Editing.PutDocumentAsync(admin, 7, SheetOwner.Creature, creature.Metadata.Id, originalPage, default);
        await fixture.Editing.PatchFieldsAsync(admin, 7, SheetOwner.Creature, creature.Metadata.Id,
            [new FieldChange("strength", Json("17"))], default);

        var readPage = await fixture.Editing.GetDocumentAsync(admin, 7, SheetOwner.Creature, creature.Metadata.Id, default);
        var readSheet = await fixture.Reads.GetCreatureAsync(admin, 7, creature.Metadata.Id, default);
        Assert.Equal(originalPage, readPage);
        var readField = Assert.Single(readSheet.Fields.BaseFields).Field;
        Assert.Equal("strength", readField.Key);
        Assert.Equal(17, readField.EffectiveValue.GetInt64());
        Assert.True(readField.IsExplicit);

        var replacementPage = Encoding.UTF8.GetBytes("# Cave Troll\n\nRevised description.");
        await fixture.Editing.PutDocumentAsync(admin, 7, SheetOwner.Creature, creature.Metadata.Id, replacementPage, default);
        Assert.Equal(replacementPage,
            await fixture.Editing.GetDocumentAsync(admin, 7, SheetOwner.Creature, creature.Metadata.Id, default));
        var afterReplacement = Assert.Single((await fixture.Reads.GetCreatureAsync(admin, 7, creature.Metadata.Id, default)).Fields.BaseFields).Field;
        Assert.Equal("strength", afterReplacement.Key);
        Assert.Equal(17, afterReplacement.EffectiveValue.GetInt64());
        Assert.True(afterReplacement.IsExplicit);
    }

    private static JsonElement Json(string value)
    {
        using var document = JsonDocument.Parse(value);
        return document.RootElement.Clone();
    }
}
