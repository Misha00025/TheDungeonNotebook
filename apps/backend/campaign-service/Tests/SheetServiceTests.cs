using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Configuration;
using Tdn.Campaigns.Operations;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Views;
using FieldValueType = Tdn.Campaigns.Sheets.ValueType;

namespace CampaignService.Tests;

public partial class SheetServiceTests
{
    private static readonly Subject Admin = new(SubjectType.Admin, 9);
    private static readonly Subject Member = new(SubjectType.User, 200);

    [Fact]
    public async Task TemplateReadsDoNotWriteAndCharacterStartsWithCurrentFallback()
    {
        var fixture = CreateFixture();
        var empty = await fixture.Templates.GetAsync(Admin, 7, default);
        Assert.Empty(empty.Data.BaseFields);
        Assert.Empty(empty.Data.VirtualFields);
        Assert.Equal(0, fixture.Data.Writes);
        await SetTemplate(fixture, Base("strength", FieldValueType.Integer, "2"));
        var character = await CreateCharacter(fixture, new CharacterCreate("Character", null, null));
        var writes = fixture.Data.Writes;

        var raw = await fixture.Reads.GetRawAsync(Admin, 7, character.Id, default);
        Assert.Equal(2, raw.BaseFields.Single().EffectiveValue.GetInt64());
        Assert.False(raw.BaseFields.Single().IsExplicit);
        Assert.Empty((await fixture.Characters.GetAsync(Admin, 7, character.Id, default)).Data.BaseValues);
        Assert.Equal(writes, fixture.Data.Writes);

        var templateWrites = fixture.Data.Writes;
        await SetTemplate(fixture, Base("strength", FieldValueType.Integer, "12"));
        var updated = (await fixture.Reads.GetRawAsync(Admin, 7, character.Id, default)).BaseFields.Single();
        Assert.Equal(12, updated.EffectiveValue.GetInt64());
        Assert.False(updated.IsExplicit);
        Assert.Equal(templateWrites + 1, fixture.Data.Writes);
    }

    [Fact]
    public async Task CharacterImportanceSettingsAffectLaterCreationAndAreReadableButGmOnlyToChange()
    {
        var fixture = CreateFixture();
        var first = await CreateCharacter(fixture, new CharacterCreate("First", null, null));
        Assert.Equal(Importance.Background, first.Importance);

        await fixture.Characters.PatchSettingsAsync(Admin, 7, Importance.Key, default);
        Assert.Equal(new CharacterSettings(Importance.Key),
            await fixture.Characters.GetSettingsAsync(Member, 7, default));

        var forbidden = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Characters.PatchSettingsAsync(Member, 7, Importance.Background, default));
        Assert.Equal(ApplicationFailureCategory.Forbidden, forbidden.Category);

        var second = await CreateCharacter(fixture, new CharacterCreate("Second", null, null));
        Assert.Equal(Importance.Key, second.Importance);
        Assert.Equal(Importance.Background,
            (await fixture.Characters.GetAsync(Admin, 7, first.Id, default)).Metadata.Importance);
    }

    [Fact]
    public async Task RemovedFieldIsHiddenAndCompatibleKeyRestoresExplicitValue()
    {
        var fixture = CreateFixture();
        await SetTemplate(fixture, Base("value", FieldValueType.Integer, "1"));
        var character = await CreateCharacter(fixture, new CharacterCreate("Character", null, null));
        await fixture.Editing.PatchFieldsAsync(Admin, 7, SheetOwner.Character, character.Id,
            [Change("value", "91")], default);

        await SetTemplate(fixture);
        Assert.Empty((await fixture.Reads.GetRawAsync(Admin, 7, character.Id, default)).BaseFields);
        await SetTemplate(fixture, Base("value", FieldValueType.Integer, "4"));
        var restored = (await fixture.Reads.GetRawAsync(Admin, 7, character.Id, default)).BaseFields.Single();
        Assert.Equal(91, restored.EffectiveValue.GetInt64());
        Assert.True(restored.IsExplicit);

    }

    [Fact]
    public async Task TypeChangeAndReturnDoesNotResurrectOlderExplicitValue()
    {
        var fixture = CreateFixture();
        await SetTemplate(fixture, Base("value", FieldValueType.Integer, "1"));
        var character = await CreateCharacter(fixture, new CharacterCreate("Character", null, null));
        await fixture.Editing.PatchFieldsAsync(Admin, 7, SheetOwner.Character, character.Id, [Change("value", "5")], default);

        await SetTemplate(fixture, Base("value", FieldValueType.String, "\"text\""));
        await SetTemplate(fixture, Base("value", FieldValueType.Integer, "7"));

        var field = (await fixture.Reads.GetRawAsync(Admin, 7, character.Id, default)).BaseFields.Single();
        Assert.Equal(7, field.EffectiveValue.GetInt64());
        Assert.False(field.IsExplicit);
        Assert.Equal(3, fixture.Data.GetTemplate(7).BaseFields.Single().TypeRevision);
        var saved = fixture.Data.Characters[character.Id].BaseValues.Single();
        Assert.Equal(5, saved.Value.GetInt64());
        Assert.Equal(1, saved.TypeRevision);
    }

    [Fact]
    public async Task RemovedChoiceMakesWholeExplicitSelectionIncompatibleWithoutCleanup()
    {
        var fixture = CreateFixture();
        await SetTemplate(fixture, Base("colors", FieldValueType.MultiChoice, "[\"blue\"]",
            [new ChoiceOption("red", "Red"), new ChoiceOption("blue", "Blue")]));
        var character = await CreateCharacter(fixture, new CharacterCreate("Character", null, null));
        await fixture.Editing.PatchFieldsAsync(Admin, 7, SheetOwner.Character, character.Id,
            [Change("colors", "[\"red\",\"blue\"]")], default);

        await SetTemplate(fixture, Base("colors", FieldValueType.MultiChoice, "[\"blue\"]", [new ChoiceOption("blue", "Blue")]));

        var field = (await fixture.Reads.GetRawAsync(Admin, 7, character.Id, default)).BaseFields.Single();
        Assert.Equal("[\"blue\"]", field.EffectiveValue.GetRawText());
        Assert.False(field.IsExplicit);
        Assert.Equal("[\"red\",\"blue\"]", fixture.Data.Characters[character.Id].BaseValues.Single().Value.GetRawText());
    }

    [Fact]
    public async Task ExplicitFalseZeroEmptyStringAndEmptyArrayArePreserved()
    {
        var fixture = CreateFixture();
        await SetTemplate(fixture,
            Base("integer", FieldValueType.Integer, "1"),
            Base("boolean", FieldValueType.Boolean, "true"),
            Base("string", FieldValueType.String, "\"default\""),
            Base("multi", FieldValueType.MultiChoice, "[\"a\"]", [new ChoiceOption("a", "A")]));
        var character = await CreateCharacter(fixture, new CharacterCreate("Character", null, null));

        await fixture.Editing.PatchFieldsAsync(Admin, 7, SheetOwner.Character, character.Id,
            [Change("integer", "0"), Change("boolean", "false"), Change("string", "\"\""), Change("multi", "[]")], default);

        var values = (await fixture.Reads.GetRawAsync(Admin, 7, character.Id, default)).BaseFields.ToDictionary(x => x.Key);
        Assert.Equal(0, values["integer"].EffectiveValue.GetInt64());
        Assert.False(values["boolean"].EffectiveValue.GetBoolean());
        Assert.Equal("", values["string"].EffectiveValue.GetString());
        Assert.Equal(0, values["multi"].EffectiveValue.GetArrayLength());
        Assert.All(values.Values, x => Assert.True(x.IsExplicit));
    }

    [Fact]
    public async Task ResetOfMissingExplicitValueLeavesNoDataDocumentAndKeepsFallback()
    {
        var fixture = CreateFixture();
        await SetTemplate(fixture, Base("value", FieldValueType.Integer, "3"));
        var character = await CreateCharacter(fixture, new CharacterCreate("Character", null, null));

        await fixture.Editing.PatchFieldsAsync(Admin, 7, SheetOwner.Character, character.Id,
            [new FieldChange("value", Element("null"))], default);

        Assert.False(fixture.Data.Characters.ContainsKey(character.Id));
        var raw = (await fixture.Reads.GetRawAsync(Admin, 7, character.Id, default)).BaseFields.Single();
        Assert.Equal(3, raw.EffectiveValue.GetInt64());
        Assert.False(raw.IsExplicit);
    }

    [Fact]
    public async Task MixedFieldPatchChangesOnlyAddressedValuesAndRejectsInvalidBatch()
    {
        var fixture = CreateFixture();
        await SetTemplate(fixture,
            Base("hp", FieldValueType.Integer, "7"),
            Base("title", FieldValueType.String, "\"fallback title\""),
            Base("untouched", FieldValueType.Integer, "2"));
        var character = await CreateCharacter(fixture, new CharacterCreate("Character", null, null));
        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, true, default);
        await fixture.Editing.PatchFieldsAsync(Member, 7, SheetOwner.Character, character.Id,
            [Change("hp", "12"), Change("title", "\"saved title\""), Change("untouched", "44")], default);

        await fixture.Editing.PatchFieldsAsync(Member, 7, SheetOwner.Character, character.Id,
            [Change("hp", "0"), new FieldChange("title", Element("null"))], default);

        var full = await fixture.Characters.GetAsync(Member, 7, character.Id, default);
        var explicitValues = full.Data.BaseValues.ToDictionary(x => x.Key);
        Assert.Equal(0, explicitValues["hp"].Value.GetInt64());
        Assert.False(explicitValues.ContainsKey("title"));
        Assert.Equal(44, explicitValues["untouched"].Value.GetInt64());
        var raw = (await fixture.Reads.GetRawAsync(Member, 7, character.Id, default)).BaseFields.ToDictionary(x => x.Key);
        Assert.Equal("fallback title", raw["title"].EffectiveValue.GetString());
        Assert.False(raw["title"].IsExplicit);
        Assert.Equal(0, raw["hp"].EffectiveValue.GetInt64());
        Assert.True(raw["hp"].IsExplicit);
        Assert.Equal(44, raw["untouched"].EffectiveValue.GetInt64());

        var invalid = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Editing.PatchFieldsAsync(
            Member, 7, SheetOwner.Character, character.Id,
            [Change("hp", "5"), Change("title", "true")], default));
        Assert.Equal(ApplicationFailureCategory.InvalidInput, invalid.Category);
        Assert.Equal("invalid_value", invalid.Code);

        var after = await fixture.Characters.GetAsync(Member, 7, character.Id, default);
        Assert.Equal(0, after.Data.BaseValues.Single(x => x.Key == "hp").Value.GetInt64());
        Assert.DoesNotContain(after.Data.BaseValues, x => x.Key == "title");
        Assert.Equal(44, after.Data.BaseValues.Single(x => x.Key == "untouched").Value.GetInt64());
        Assert.Equal("fallback title", (await fixture.Reads.GetRawAsync(Member, 7, character.Id, default))
            .BaseFields.Single(x => x.Key == "title").EffectiveValue.GetString());
    }

    [Fact]
    public async Task TemplateRejectsDuplicateBaseAndVirtualKeysWithoutWriting()
    {
        var fixture = CreateFixture();
        await SetTemplate(fixture, Base("same", FieldValueType.Integer, "1"));
        var formula = await fixture.Formulas.CreateAsync(Admin, 7, "constant", new FormulaContent("2", []), default);
        var writes = fixture.Data.Writes;

        var invalid = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Templates.PatchDataAsync(Admin, 7,
            new TemplateDataChange(null,
                [new VirtualDefinition("same", "Same", "", NumericResultType.Integer, formula.Metadata.Id, [])]), default));

        Assert.Equal(ApplicationFailureCategory.InvalidInput, invalid.Category);
        Assert.Equal("duplicate_field_key", invalid.Code);
        Assert.Equal(writes, fixture.Data.Writes);
        Assert.Equal("same", fixture.Data.GetTemplate(7).BaseFields.Single().Key);
        Assert.Empty(fixture.Data.GetTemplate(7).VirtualFields);
    }

    [Fact]
    public async Task SingletonTemplateRejectsInvalidFieldsBeforeMongoWrite()
    {
        var fixture = CreateFixture();
        var nullEntry = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Templates.PutDataAsync(Admin, 7,
            new TemplateDataChange([null!], []), default));
        Assert.Equal(ApplicationFailureCategory.InvalidInput, nullEntry.Category);
        Assert.Equal("invalid_field", nullEntry.Code);
        Assert.Equal(0, fixture.Data.Writes);

        var missingDescription = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Templates.PutMetadataAsync(Admin, 7, new TemplateMetadataChange("Template", null), default));
        Assert.Equal(ApplicationFailureCategory.InvalidInput, missingDescription.Category);
        Assert.Equal("invalid_request", missingDescription.Code);
        Assert.Equal(0, fixture.Data.Writes);

        var missingFields = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Templates.PutDataAsync(Admin, 7,
            new TemplateDataChange(null, []), default));
        Assert.Equal(ApplicationFailureCategory.InvalidInput, missingFields.Category);
        Assert.Equal("invalid_request", missingFields.Code);
        Assert.Equal(0, fixture.Data.Writes);

        var duplicate = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Templates.PutDataAsync(Admin, 7,
            new TemplateDataChange(
                [Base("duplicate", FieldValueType.Integer, "1"), Base("duplicate", FieldValueType.Integer, "2")], []), default));
        Assert.Equal(ApplicationFailureCategory.InvalidInput, duplicate.Category);
        Assert.Equal("duplicate_field_key", duplicate.Code);
        Assert.Equal(0, fixture.Data.Writes);
    }

    [Fact]
    public async Task SingletonTemplateMongoFailuresPropagateWithoutRemovingSqlRowOrRetrying()
    {
        var fixture = CreateFixture();
        fixture.Data.WriteFailure = new SheetStoreException(unavailable: true);
        var beforeCreate = fixture.Data.Writes;
        var createFailure = await Assert.ThrowsAsync<SheetStoreException>(() => fixture.Templates.PutDataAsync(Admin, 7,
            new TemplateDataChange([Base("value", FieldValueType.Integer, "1")], []), default));
        Assert.True(createFailure.Unavailable);
        Assert.Equal(beforeCreate + 1, fixture.Data.Writes);
        Assert.Single(fixture.Resources.Templates);
        Assert.Empty(fixture.Data.GetTemplate(7).BaseFields);

        fixture.Data.WriteFailure = null;
        await SetTemplate(fixture, Base("value", FieldValueType.Integer, "1"));
        var existing = fixture.Data.GetTemplate(7);
        fixture.Data.WriteFailure = new SheetStoreException(unavailable: true);
        var beforeReplace = fixture.Data.Writes;
        var replaceFailure = await Assert.ThrowsAsync<SheetStoreException>(() => fixture.Templates.PutDataAsync(Admin, 7,
            new TemplateDataChange([Base("value", FieldValueType.Integer, "9")], []), default));
        Assert.True(replaceFailure.Unavailable);
        Assert.Equal(beforeReplace + 1, fixture.Data.Writes);
        Assert.Single(fixture.Resources.Templates);
        Assert.Equal(existing, fixture.Data.GetTemplate(7));
    }

    [Fact]
    public async Task FormulaEditsFeedCurrentComputedSheetWithoutWritingOnRead()
    {
        var fixture = CreateFixture();
        var formula = await fixture.Formulas.CreateAsync(Admin, 7, "current", new FormulaContent("2", []), default);
        await SetTemplate(fixture, [Base("score", FieldValueType.Integer, "1")],
            [new VirtualDefinition("total", "Total", "", NumericResultType.Integer, formula.Metadata.Id, [])]);
        var character = await CreateCharacter(fixture, new CharacterCreate("Character", null, null));
        var writes = fixture.Data.Writes;
        var reads = fixture.Data.Reads;
        var first = await fixture.Reads.GetComputedAsync(Admin, 7, character.Id, default);
        Assert.Equal(2L, first.VirtualFields.Single().Value);
        Assert.Equal(writes, fixture.Data.Writes);
        Assert.Equal(reads + 3, fixture.Data.Reads);

        await fixture.Formulas.PutDataAsync(Admin, 7, formula.Metadata.Id, new FormulaDataChange("4", []), default);
        var second = await fixture.Reads.GetComputedAsync(Admin, 7, character.Id, default);
        Assert.Equal(4L, second.VirtualFields.Single().Value);
        await fixture.Formulas.PutDataAsync(Admin, 7, formula.Metadata.Id, new FormulaDataChange("5", []), default);
        Assert.Equal(5L, (await fixture.Reads.GetComputedAsync(Admin, 7, character.Id, default)).VirtualFields.Single().Value);
    }

    [Fact]
    public async Task BaseAndDescriptionUpdatesPreserveSharedVirtualFieldsAndBindings()
    {
        var fixture = CreateFixture();
        await SetTemplate(fixture, [Base("score", FieldValueType.Integer, "1")], []);
        var formula = await fixture.Formulas.CreateAsync(Admin, 7, "total", new FormulaContent("base + 1", ["base"]), default);
        var virtualField = new VirtualDefinition("total", "Total", "", NumericResultType.Integer, formula.Metadata.Id,
            new Dictionary<string, FieldSource> { ["base"] = new(FieldSourceKind.Base, "score") });
        await fixture.Templates.PatchDataAsync(Admin, 7, new TemplateDataChange(null, [virtualField]), default);
        await fixture.Templates.PatchDataAsync(Admin, 7, new TemplateDataChange(
            [Base("score", FieldValueType.Integer, "2")], null), default);
        await fixture.Templates.PatchMetadataAsync(Admin, 7, new TemplateMetadataChange(null, "Updated template"), default);
        var character = await CreateCharacter(fixture, new CharacterCreate("Character", "Before", null));
        await fixture.Characters.PutAsync(Admin, 7, character.Id,
            new CharacterUpdate("Character", "Updated character", Importance.Background), default);
        await fixture.Editing.PatchFieldsAsync(Admin, 7, SheetOwner.Character, character.Id, [Change("score", "3")], default);

        var template = await fixture.Templates.GetAsync(Admin, 7, default);
        Assert.Equal("Updated template", template.Metadata.Description);
        var savedVirtual = template.Data.VirtualFields.Single();
        Assert.Equal(virtualField.Key, savedVirtual.Key);
        Assert.Equal(virtualField.FormulaId, savedVirtual.FormulaId);
        Assert.Equal(virtualField.Bindings.Single(), savedVirtual.Bindings.Single());
        var computed = await fixture.Reads.GetComputedAsync(Admin, 7, character.Id, default);
        Assert.Equal("Updated character", computed.Description);
        Assert.Equal(4L, computed.VirtualFields.Single().Value);
    }

    [Fact]
    public async Task DefinitionAccessIsCampaignScopedAndDoesNotGrantUnassignedCharacterAccess()
    {
        var fixture = CreateFixture(membersCanReadDefinitions: false);
        fixture.Campaigns.SeedCampaign(8);
        fixture.Campaigns.SeedMember(8, 200, false);
        await fixture.SettingsStore.SetMembersCanReadDefinitionsAsync(8, true, default);
        await SetTemplate(fixture, [Base("value", FieldValueType.Integer, "2")]);
        var formula = await fixture.Formulas.CreateAsync(Admin, 7, "owned elsewhere", new FormulaContent("2", []), default);

        await fixture.Settings.PatchAsync(Admin, 7, DefinitionAccessPatch(true), default);
        Assert.Equal(7, (await fixture.Templates.GetAsync(Member, 7, default)).Metadata.CampaignId);
        var unassigned = await CreateCharacter(fixture, new CharacterCreate("Unassigned", null, null));
        var deniedWhileDefinitionsReadable = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Characters.GetAsync(Member, 7, unassigned.Id, default));
        Assert.Equal(ApplicationFailureCategory.Forbidden, deniedWhileDefinitionsReadable.Category);
        await fixture.Settings.PatchAsync(Admin, 7, DefinitionAccessPatch(false), default);

        var forbidden = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Templates.GetAsync(Member, 7, default));
        Assert.Equal(ApplicationFailureCategory.Forbidden, forbidden.Category);
        Assert.Equal("forbidden", forbidden.Code);
        Assert.Equal(8, (await fixture.Templates.GetAsync(Member, 8, default)).Metadata.CampaignId);
        var crossCampaign = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Formulas.GetAsync(Member, 8, formula.Metadata.Id, default));
        Assert.Equal(ApplicationFailureCategory.NotFound, crossCampaign.Category);
        Assert.Equal("not_found", crossCampaign.Code);

        var missingGrant = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Characters.GetAsync(Member, 7, unassigned.Id, default));
        Assert.Equal(ApplicationFailureCategory.Forbidden, missingGrant.Category);
        Assert.Equal("forbidden", missingGrant.Code);
    }

    [Fact]
    public async Task FormulaDefinitionReadsUseConfiguredAccessAndCampaignScope()
    {
        var fixture = CreateFixture(membersCanReadDefinitions: false);
        await fixture.Formulas.CreateAsync(Admin, 7, "owned", new FormulaContent("1", []), default);

        var forbidden = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Formulas.ListAsync(Member, 7, new NamedListQuery(), default));
        Assert.Equal(ApplicationFailureCategory.Forbidden, forbidden.Category);
        Assert.Equal("forbidden", forbidden.Code);
        var missing = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Formulas.ListAsync(new Subject(SubjectType.User, 999), 7, new NamedListQuery(), default));
        Assert.Equal(ApplicationFailureCategory.NotFound, missing.Category);
        Assert.Equal("not_found", missing.Code);
    }

    [Fact]
    public async Task ReadsDoNotWriteAndResourcesAreCampaignScoped()
    {
        var fixture = CreateFixture();
        fixture.Campaigns.SeedCampaign(8);
        await SetTemplate(fixture, Base("value", FieldValueType.Integer, "2"));
        var writes = fixture.Data.Writes;
        await fixture.Templates.GetAsync(Admin, 7, default);
        Assert.Equal(writes, fixture.Data.Writes);
        var other = await fixture.Templates.GetAsync(Admin, 8, default);
        Assert.Empty(other.Data.BaseFields);
        Assert.Empty(other.Data.VirtualFields);

        var reads = fixture.Data.Reads;
        var missingUser = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Templates.GetAsync(new Subject(SubjectType.User, 999), 7, default));
        Assert.Equal(ApplicationFailureCategory.NotFound, missingUser.Category);
        Assert.Equal("not_found", missingUser.Code);
        var missingGroup = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Templates.GetAsync(new Subject(SubjectType.Group, 8), 7, default));
        Assert.Equal(ApplicationFailureCategory.NotFound, missingGroup.Category);
        Assert.Equal("not_found", missingGroup.Code);
        Assert.Equal(reads, fixture.Data.Reads);
    }

    [Fact]
    public async Task DefinitionsReadSettingDoesNotGrantCharacterAccessAndAssignmentControlsWrites()
    {
        var fixture = CreateFixture(membersCanReadDefinitions: false);
        await SetTemplate(fixture, Base("value", FieldValueType.Integer, "2"));
        var character = await CreateCharacter(fixture, new CharacterCreate("Character", null, null));
        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, false, default);

        var visibleAssignments = await fixture.Characters.ListAssignmentsAsync(Admin, 7, character.Id, default);
        Assert.Equal(new CharacterGrant(200, false), visibleAssignments.Single());
        var raw = await fixture.Reads.GetRawAsync(Member, 7, character.Id, default);
        Assert.Equal(2, raw.BaseFields.Single().EffectiveValue.GetInt64());

        var forbidden = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Characters.PutAsync(
            Member, 7, character.Id, new CharacterUpdate("Denied", "", Importance.Background), default));
        Assert.Equal(ApplicationFailureCategory.Forbidden, forbidden.Category);
        Assert.Equal("forbidden", forbidden.Code);

        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, true, default);
        await fixture.Characters.PutAsync(Member, 7, character.Id,
            new CharacterUpdate("Allowed", "Updated", Importance.Secondary), default);
        Assert.Equal("Allowed", (await fixture.Characters.GetAsync(Member, 7, character.Id, default)).Metadata.Name);
        await fixture.Characters.DeleteAssignmentAsync(Admin, 7, character.Id, 200, default);
        var revoked = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Characters.GetAsync(Member, 7, character.Id, default));
        Assert.Equal(ApplicationFailureCategory.Forbidden, revoked.Category);
        Assert.Equal("forbidden", revoked.Code);
    }

    [Fact]
    public async Task AssignmentInsertReplacementRemovalAndWriterPermissionUseCurrentMembership()
    {
        var fixture = CreateFixture();
        var character = await CreateCharacter(fixture, new CharacterCreate("Character", null, null));
        var first = await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, false, default);
        Assert.True(first.Created);
        Assert.False((await fixture.Characters.GetAsync(Member, 7, character.Id, default)).Permissions.CanWrite);

        var forbidden = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Editing.PatchFieldsAsync(
            Member, 7, SheetOwner.Character, character.Id, [], default));
        Assert.Equal(ApplicationFailureCategory.Forbidden, forbidden.Category);
        var replacement = await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, true, default);
        Assert.False(replacement.Created);
        Assert.True((await fixture.Characters.GetAsync(Member, 7, character.Id, default)).Permissions.CanWrite);
        await fixture.Characters.DeleteAssignmentAsync(Admin, 7, character.Id, 200, default);
        Assert.Empty(fixture.Resources.Assignments);
        var hidden = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Characters.GetAsync(Member, 7, character.Id, default));
        Assert.Equal(ApplicationFailureCategory.Forbidden, hidden.Category);
    }

    [Fact]
    public async Task AssignmentRequiresExistingCampaignMember()
    {
        var fixture = CreateFixture();
        var character = await CreateCharacter(fixture, new CharacterCreate("Character", null, null));
        var missing = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, -1, true, default));
        Assert.Equal(ApplicationFailureCategory.NotFound, missing.Category);
        Assert.Equal("not_found", missing.Code);
        Assert.Empty(fixture.Resources.Assignments);
    }

    [Fact]
    public async Task MetadataAndMarkdownAreIndependentAndReaderCannotWriteDocument()
    {
        var fixture = CreateFixture();
        await SetTemplate(fixture, Base("strength", FieldValueType.Integer, "8"));
        var character = await CreateCharacter(fixture, new CharacterCreate("Character", "Short description", null));
        Assert.Equal(Importance.Background, character.Importance);
        var explicitCharacter = await CreateCharacter(fixture, new CharacterCreate("Explicit", null, Importance.Key));
        Assert.Equal(Importance.Key, explicitCharacter.Importance);
        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 200, true, default);
        fixture.Campaigns.SeedMember(7, 201, false);
        await fixture.Characters.PutAssignmentAsync(Admin, 7, character.Id, 201, false, default);
        await fixture.Editing.PatchFieldsAsync(Admin, 7, SheetOwner.Character, character.Id, [Change("strength", "12")], default);
        var storedDataWrites = fixture.Data.Writes;
        var firstDraft = Encoding.UTF8.GetBytes("# Notes\n\nFirst draft.");
        await fixture.Editing.PutDocumentAsync(Member, 7, SheetOwner.Character, character.Id, firstDraft, default);
        Assert.Equal(firstDraft, await fixture.Editing.GetDocumentAsync(new Subject(SubjectType.User, 100), 7,
            SheetOwner.Character, character.Id, default));
        var completed = Encoding.UTF8.GetBytes("# Notes\n\nFirst draft.\n\nGM addition.");
        await fixture.Editing.PutDocumentAsync(new Subject(SubjectType.User, 100), 7, SheetOwner.Character, character.Id, completed, default);
        var reader = new Subject(SubjectType.User, 201);
        Assert.Equal(completed, await fixture.Editing.GetDocumentAsync(reader, 7, SheetOwner.Character, character.Id, default));

        var denied = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Editing.PutDocumentAsync(
            reader, 7, SheetOwner.Character, character.Id, Encoding.UTF8.GetBytes("Reader change"), default));
        Assert.Equal(ApplicationFailureCategory.Forbidden, denied.Category);
        Assert.Equal("forbidden", denied.Code);
        Assert.Equal(completed, await fixture.Editing.GetDocumentAsync(Member, 7, SheetOwner.Character, character.Id, default));
        await fixture.Characters.PutAsync(Member, 7, character.Id,
            new CharacterUpdate("Renamed", "Changed description", Importance.Secondary), default);
        await fixture.Editing.PutDocumentAsync(Member, 7, SheetOwner.Character, character.Id, [], default);
        Assert.Empty(await fixture.Editing.GetDocumentAsync(Member, 7, SheetOwner.Character, character.Id, default));
        var after = await fixture.Characters.GetAsync(Member, 7, character.Id, default);
        Assert.Equal("Renamed", after.Metadata.Name);
        Assert.Equal(Importance.Secondary, after.Metadata.Importance);
        Assert.Equal("Changed description", after.Metadata.Description);
        Assert.Equal(12, after.Data.BaseValues.Single(x => x.Key == "strength").Value.GetInt64());
        Assert.Equal(storedDataWrites, fixture.Data.Writes);
    }

    [Fact]
    public async Task InvalidMetadataDoesNotChangePreviouslySavedValueAndTemplateMetadataDoesNotRewriteData()
    {
        var fixture = CreateFixture();
        await SetTemplate(fixture, Base("value", FieldValueType.Integer, "3"));
        await fixture.Templates.PutMetadataAsync(Admin, 7, new TemplateMetadataChange("Old", "Description"), default);
        var beforeWrites = fixture.Data.Writes;
        await fixture.Templates.PutMetadataAsync(Admin, 7, new TemplateMetadataChange("New", "Updated"), default);
        Assert.Equal(beforeWrites, fixture.Data.Writes);
        Assert.Single(fixture.Data.GetTemplate(7).BaseFields);

        var character = await CreateCharacter(fixture, new CharacterCreate("Character", "Valid", null));
        var invalid = await Assert.ThrowsAsync<ApplicationFailureException>(() => fixture.Characters.PutAsync(
            Admin, 7, character.Id, new CharacterUpdate(" ", "Bad", Importance.Key), default));
        Assert.Equal(ApplicationFailureCategory.InvalidInput, invalid.Category);
        Assert.Equal("invalid_name", invalid.Code);
        Assert.Equal("Character", (await fixture.Characters.GetAsync(Admin, 7, character.Id, default)).Metadata.Name);
        Assert.Equal("Valid", (await fixture.Characters.GetAsync(Admin, 7, character.Id, default)).Metadata.Description);
    }

    [Fact]
    public async Task FormulaPublicationUnknownSqlOutcomeKeepsPreparedDocumentAndDoesNotRetry()
    {
        var fixture = CreateFixture();
        fixture.Resources.FormulaCreateFailure = new CampaignStoreException(writeOutcomeUnknown: true);

        var unknown = await Assert.ThrowsAsync<CampaignStoreException>(() =>
            fixture.Formulas.CreateAsync(Admin, 7, "formula", new FormulaContent("1", []), default));

        Assert.True(unknown.WriteOutcomeUnknown);
        Assert.Empty(fixture.Resources.Formulas);
        Assert.Equal(1, fixture.Resources.FormulaCreateAttempts);
        Assert.Single(fixture.Data.Formulas);
        Assert.Equal(1, fixture.Data.Writes);
    }

    private static WritableFields DefinitionAccessPatch(bool value) => new(new Dictionary<string, WritableFieldValue>
    {
        ["access"] = new(WritableFieldValueKind.Object, ObjectValue: new Dictionary<string, WritableFieldValue>
        {
            ["membersCanReadDefinitions"] = new(WritableFieldValueKind.Boolean, BooleanValue: value)
        })
    });

    private static Task<TemplateData> SetTemplate(Fixture fixture, params BaseDefinition[] fields) =>
        SetTemplate(fixture, fields, []);

    private static Task<TemplateData> SetTemplate(
        Fixture fixture, BaseDefinition[] fields, VirtualDefinition[] virtualFields) =>
        fixture.Templates.PutDataAsync(Admin, 7, new TemplateDataChange(fields, virtualFields), default);

    private static BaseDefinition Base(string key, FieldValueType type, string value, ChoiceOption[]? options = null) =>
        new(key, key, string.Empty, type, Element(value), options ?? []);

    private static FieldChange Change(string key, string value) => new(key, Element(value));

    private static JsonElement Element(string value)
    {
        using var document = JsonDocument.Parse(value);
        return document.RootElement.Clone();
    }

    internal sealed record Fixture(
        FakeCampaignStore Campaigns,
        FakeResourceStore Resources,
        FakeContentStore Content,
        TemplateApplicationService Templates,
        FormulaApplicationService Formulas,
        ICharacterAccess CharacterAccess,
        CharacterCreation Creation,
        CharacterApplicationService Characters,
        ICreatureAccess CreatureAccess,
        CreatureApplicationService Creatures,
        SheetEditingService Editing,
        SheetReadService Reads,
        ViewApplicationService Views,
        PresentationApplicationService Presentation,
        FakeSheetDataStore Data,
        FakeMarkdownFiles Files,
        IFormulaReader FormulaReader,
        RedisOperationExecutor Operations,
        ICampaignAccess Access,
        FakeCampaignSettingsStore SettingsStore,
        CampaignSettingsApplicationService Settings,
        CampaignMembershipApplicationService Memberships);
}
