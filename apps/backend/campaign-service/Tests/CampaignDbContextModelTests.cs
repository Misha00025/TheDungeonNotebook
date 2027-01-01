using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Pomelo.EntityFrameworkCore.MySql.Infrastructure;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Journal;
using Tdn.Campaigns.Materials;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;

namespace CampaignService.Tests;

public sealed class CampaignDbContextModelTests
{
    [Fact]
    public void ActiveBaselineContainsCatalogTablesWithoutLegacyOrDestructiveOperations()
    {
        using var context = CreateContext();
        Assert.False(context.Database.HasPendingModelChanges());
        var model = context.Model;
        var item = model.FindEntityType(typeof(CatalogEntry<ItemCatalog>))!;
        var skill = model.FindEntityType(typeof(CatalogEntry<SkillCatalog>))!;
        var characterItem = model.FindEntityType(typeof(CharacterCatalogEntry<ItemCatalog>))!;
        var characterSkill = model.FindEntityType(typeof(CharacterCatalogEntry<SkillCatalog>))!;
        Assert.Equal("ItemDefinitions", item.GetTableName());
        Assert.Equal("SkillDefinitions", skill.GetTableName());
        Assert.Equal("CharacterItems", characterItem.GetTableName());
        Assert.Equal("CharacterSkills", characterSkill.GetTableName());
        Assert.Null(model.FindEntityType(typeof(CatalogEntry<>)));
        Assert.Null(model.FindEntityType(typeof(CharacterCatalogEntry<>)));
        Assert.DoesNotContain(model.GetEntityTypes(), entity => entity.GetTableName() is "ItemAdditionReceipts" or "SkillAdditionReceipts");
        Assert.Null(item.FindProperty("Kind"));
        Assert.Null(skill.FindProperty("Kind"));
        Assert.DoesNotContain(model.GetEntityTypes(), entity => entity.GetProperties().Any(property => property.Name == "CatalogKind"));

        var characterItemCatalogFk = Assert.Single(characterItem.GetForeignKeys(), x => x.PrincipalEntityType.ClrType == typeof(CatalogEntry<ItemCatalog>));
        var characterSkillCatalogFk = Assert.Single(characterSkill.GetForeignKeys(), x => x.PrincipalEntityType.ClrType == typeof(CatalogEntry<SkillCatalog>));
        Assert.Equal(typeof(CatalogEntry<ItemCatalog>), characterItemCatalogFk.PrincipalEntityType.ClrType);
        Assert.Equal(typeof(CatalogEntry<SkillCatalog>), characterSkillCatalogFk.PrincipalEntityType.ClrType);
        Assert.Equal("decimal(65,28)", characterItem.FindProperty(nameof(CharacterCatalogEntry<ItemCatalog>.Quantity))!.GetColumnType());
        Assert.True(characterItem.FindProperty(nameof(CharacterCatalogEntry<ItemCatalog>.MetadataRevision))!.IsConcurrencyToken);
        Assert.True(characterSkill.FindProperty(nameof(CharacterCatalogEntry<SkillCatalog>.MetadataRevision))!.IsConcurrencyToken);

        var migrator = context.Database.GetService<IMigrator>();
        var script = migrator.GenerateScript();
        foreach (var table in new[] { "ItemDefinitions", "CharacterItems", "SkillDefinitions", "CharacterSkills", "CampaignTemplate", "Character", "BestiaryCreature", "CharacterAssignment", "Formula", "View" })
            Assert.Contains($"CREATE TABLE `{table}`", script);
        Assert.DoesNotContain("INSERT INTO `ItemDefinitions`", script);
        Assert.DoesNotContain("INSERT INTO `SkillDefinitions`", script);
        foreach (var table in new[] { "Campaigns", "CampaignMembers", "CatalogEntries", "CharacterCatalogEntries", "CatalogAdditionReceipts", "JournalStatuses" })
            Assert.DoesNotContain($"CREATE TABLE `{table}`", script);
        Assert.DoesNotContain("DROP TABLE", script);

        var migrationAssembly = context.GetService<IMigrationsAssembly>();
        Assert.Equal(new[] { "20261229000100_CampaignCalendarJournal", "20261231000100_WorldSystemMaterials", "20270101000100_CharactersAndGameSystem" }, migrationAssembly.Migrations.Keys);
        foreach (var migrationId in migrationAssembly.Migrations.Keys)
        {
            var migration = migrationAssembly.CreateMigration(migrationAssembly.Migrations[migrationId], context.Database.ProviderName!);
            Assert.All(migration.UpOperations, operation => Assert.IsNotType<DropTableOperation>(operation));
            Assert.All(migration.UpOperations, operation => Assert.IsNotType<DropForeignKeyOperation>(operation));
        }
        var activeModel = context.GetService<IDesignTimeModel>().Model;
        Assert.Equal("WorldMaterial", activeModel.FindEntityType(typeof(WorldMaterial))!.GetTableName());
        Assert.Equal("SystemMaterial", activeModel.FindEntityType(typeof(SystemMaterial))!.GetTableName());
        Assert.Null(activeModel.FindEntityType("Tdn.Campaigns.WorldContent.WorldMaterial"));
    }

    [Fact]
    public void MigrationTargetModelsAreFrozenAndPreserveHistoricalTableNames()
    {
        using var context = CreateContext();
        var migrations = context.GetService<IMigrationsAssembly>();
        Assert.Equal(new[] { "20261229000100_CampaignCalendarJournal", "20261231000100_WorldSystemMaterials", "20270101000100_CharactersAndGameSystem" }, migrations.Migrations.Keys);
        var migration = migrations.Migrations["20261229000100_CampaignCalendarJournal"];
        var instance = migrations.CreateMigration(migration, context.Database.ProviderName!);
        var frozenTarget = instance.TargetModel;
        var snapshot = migrations.ModelSnapshot!.Model;
        var currentModel = context.GetService<IDesignTimeModel>().Model;
        foreach (var type in new[]
        {
            typeof(Campaign), typeof(CampaignMember), typeof(JournalRecord), typeof(JournalParticipant),
            typeof(CatalogEntry<ItemCatalog>), typeof(CatalogEntry<SkillCatalog>),
            typeof(CharacterCatalogEntry<ItemCatalog>), typeof(CharacterCatalogEntry<SkillCatalog>)
        })
            Assert.Equal(currentModel.FindEntityType(type)!.GetTableName(), frozenTarget.FindEntityType(type)!.GetTableName());
        Assert.Equal("Campaign", frozenTarget.FindEntityType(typeof(Campaign))!.GetTableName());
        Assert.Equal("CampaignMember", frozenTarget.FindEntityType(typeof(CampaignMember))!.GetTableName());
        Assert.Equal("JournalRecord", frozenTarget.FindEntityType(typeof(JournalRecord))!.GetTableName());
        Assert.Equal("JournalParticipant", frozenTarget.FindEntityType(typeof(JournalParticipant))!.GetTableName());
        Assert.Equal("WorldMaterials", frozenTarget.FindEntityType("Tdn.Campaigns.WorldContent.WorldMaterial")!.GetTableName());
        Assert.Null(frozenTarget.FindEntityType("Tdn.Campaigns.Materials.WorldMaterial"));
        Assert.Null(frozenTarget.FindEntityType("Tdn.Campaigns.Materials.SystemMaterial"));
        Assert.DoesNotContain(frozenTarget.GetEntityTypes(), entity => entity.GetTableName() is "ItemAdditionReceipts" or "SkillAdditionReceipts");
        Assert.NotSame(snapshot, frozenTarget);
        Assert.Null(frozenTarget.FindEntityType(typeof(CatalogEntry<>)));
        Assert.Null(frozenTarget.FindEntityType(typeof(CharacterCatalogEntry<>)));
        Assert.Equal("CampaignTemplates", frozenTarget.FindEntityType("Tdn.Campaigns.Sheets.TemplateMetadata")!.GetTableName());
        Assert.Equal("CharacterMetadata", frozenTarget.FindEntityType("Tdn.Campaigns.Sheets.CharacterMetadata")!.GetTableName());
        Assert.Equal("BestiaryCreatures", frozenTarget.FindEntityType("Tdn.Campaigns.Sheets.BestiaryCreature")!.GetTableName());
        Assert.Equal("CharacterAssignments", frozenTarget.FindEntityType("Tdn.Campaigns.Sheets.CharacterAssignment")!.GetTableName());
        Assert.Equal("FormulaMetadata", frozenTarget.FindEntityType("Tdn.Campaigns.Sheets.FormulaMetadata")!.GetTableName());
        Assert.Equal("ViewMetadata", frozenTarget.FindEntityType("Tdn.Campaigns.Sheets.ViewMetadata")!.GetTableName());

        var next = migrations.CreateMigration(
            migrations.Migrations["20261231000100_WorldSystemMaterials"],
            context.Database.ProviderName!);
        Assert.Equal("WorldMaterial", next.TargetModel.FindEntityType("Tdn.Campaigns.Materials.WorldMaterial")!.GetTableName());
        Assert.Equal("SystemMaterial", next.TargetModel.FindEntityType("Tdn.Campaigns.Materials.SystemMaterial")!.GetTableName());
        Assert.Null(next.TargetModel.FindEntityType("Tdn.Campaigns.WorldContent.WorldMaterial"));
        Assert.Equal("CampaignTemplates", next.TargetModel.FindEntityType("Tdn.Campaigns.Sheets.TemplateMetadata")!.GetTableName());
        Assert.Equal("CharacterMetadata", next.TargetModel.FindEntityType("Tdn.Campaigns.Sheets.CharacterMetadata")!.GetTableName());
        Assert.Equal("BestiaryCreatures", next.TargetModel.FindEntityType("Tdn.Campaigns.Sheets.BestiaryCreature")!.GetTableName());
        Assert.Equal("CharacterAssignments", next.TargetModel.FindEntityType("Tdn.Campaigns.Sheets.CharacterAssignment")!.GetTableName());
        Assert.Equal("FormulaMetadata", next.TargetModel.FindEntityType("Tdn.Campaigns.Sheets.FormulaMetadata")!.GetTableName());
        Assert.Equal("ViewMetadata", next.TargetModel.FindEntityType("Tdn.Campaigns.Sheets.ViewMetadata")!.GetTableName());

        var latest = migrations.CreateMigration(
            migrations.Migrations["20270101000100_CharactersAndGameSystem"],
            context.Database.ProviderName!);
        foreach (var (entityName, clrType) in new[]
        {
            ("Tdn.Campaigns.Sheets.TemplateMetadata", typeof(TemplateMetadata)),
            ("Tdn.Campaigns.Sheets.CharacterMetadata", typeof(CharacterMetadata)),
            ("Tdn.Campaigns.Sheets.BestiaryCreature", typeof(BestiaryCreature)),
            ("Tdn.Campaigns.Sheets.CharacterAssignment", typeof(CharacterAssignment)),
            ("Tdn.Campaigns.Sheets.FormulaMetadata", typeof(FormulaMetadata)),
            ("Tdn.Campaigns.Sheets.ViewMetadata", typeof(ViewMetadata))
        })
            Assert.Equal(currentModel.FindEntityType(clrType)!.GetTableName(), latest.TargetModel.FindEntityType(entityName)!.GetTableName());
    }

    [Fact]
    public void ActiveCampaignSheetFormulaAndViewMappingsMatchStageThree()
    {
        using var context = CreateContext();
        var model = context.GetService<IDesignTimeModel>().Model;
        var campaign = model.FindEntityType(typeof(Campaign))!;
        var member = model.FindEntityType(typeof(CampaignMember))!;
        var journalRecord = model.FindEntityType(typeof(JournalRecord))!;
        var journalParticipant = model.FindEntityType(typeof(JournalParticipant))!;
        var template = model.FindEntityType(typeof(TemplateMetadata))!;
        var character = model.FindEntityType(typeof(CharacterMetadata))!;
        var creature = model.FindEntityType(typeof(BestiaryCreature))!;
        var assignment = model.FindEntityType(typeof(CharacterAssignment))!;
        var formula = model.FindEntityType(typeof(FormulaMetadata))!;
        var view = model.FindEntityType(typeof(ViewMetadata))!;
        Assert.Equal("Campaign", campaign.GetTableName());
        Assert.Equal("CampaignMember", member.GetTableName());
        Assert.Equal("JournalRecord", journalRecord.GetTableName());
        Assert.Equal("JournalParticipant", journalParticipant.GetTableName());
        Assert.Equal("CampaignTemplate", template.GetTableName());
        Assert.Equal("Character", character.GetTableName());
        Assert.Equal("BestiaryCreature", creature.GetTableName());
        Assert.Equal("CharacterAssignment", assignment.GetTableName());
        Assert.Equal("Formula", formula.GetTableName());
        Assert.Equal("View", view.GetTableName());
        Assert.Equal(new[] { nameof(Campaign.Id) }, campaign.FindPrimaryKey()!.Properties.Select(x => x.Name));
        Assert.Equal(new[] { nameof(CampaignMember.CampaignId), nameof(CampaignMember.UserId) }, member.FindPrimaryKey()!.Properties.Select(x => x.Name));
        Assert.Equal(new[] { nameof(JournalRecord.Id) }, journalRecord.FindPrimaryKey()!.Properties.Select(x => x.Name));
        Assert.Equal(new[] { nameof(JournalRecord.CampaignId), nameof(JournalRecord.Id) }, journalRecord.GetKeys().Single(x => !x.IsPrimaryKey()).Properties.Select(x => x.Name));
        Assert.Equal(new[] { nameof(JournalParticipant.CampaignId), nameof(JournalParticipant.RecordId), nameof(JournalParticipant.Side), nameof(JournalParticipant.Position) }, journalParticipant.FindPrimaryKey()!.Properties.Select(x => x.Name));
        Assert.Equal(new[] { nameof(TemplateMetadata.CampaignId) }, template.FindPrimaryKey()!.Properties.Select(x => x.Name));
        Assert.Equal(new[] { nameof(CharacterMetadata.Id) }, character.FindPrimaryKey()!.Properties.Select(x => x.Name));
        Assert.Equal(new[] { nameof(CharacterMetadata.CampaignId), nameof(CharacterMetadata.Id) }, character.GetKeys().Single(x => !x.IsPrimaryKey()).Properties.Select(x => x.Name));
        Assert.Equal(new[] { nameof(CharacterAssignment.CampaignId), nameof(CharacterAssignment.CharacterId), nameof(CharacterAssignment.UserId) }, assignment.FindPrimaryKey()!.Properties.Select(x => x.Name));
        Assert.Equal(new[] { nameof(FormulaMetadata.Id) }, formula.FindPrimaryKey()!.Properties.Select(x => x.Name));
        Assert.Single(formula.GetKeys());
        Assert.Equal(new[] { nameof(ViewMetadata.Id) }, view.FindPrimaryKey()!.Properties.Select(x => x.Name));
        Assert.Single(view.GetKeys());
        Assert.Equal(new[] { nameof(BestiaryCreature.Id) }, creature.FindPrimaryKey()!.Properties.Select(x => x.Name));
        Assert.Equal(new[] { nameof(BestiaryCreature.CampaignId), nameof(BestiaryCreature.Id) }, creature.GetKeys().Single(x => !x.IsPrimaryKey()).Properties.Select(x => x.Name));
        Assert.Contains(member.GetIndexes(), x => x.Properties.Select(p => p.Name).SequenceEqual([nameof(CampaignMember.UserId)]));
        Assert.Contains(formula.GetIndexes(), x => x.Properties.Select(p => p.Name).SequenceEqual([nameof(FormulaMetadata.CampaignId)]));
        Assert.Contains(view.GetIndexes(), x => x.Properties.Select(p => p.Name).SequenceEqual([nameof(ViewMetadata.CampaignId)]));
        Assert.Equal(DeleteBehavior.Restrict, Assert.Single(member.GetForeignKeys()).DeleteBehavior);
        Assert.Equal(new[] { nameof(CampaignMember.CampaignId) }, Assert.Single(member.GetForeignKeys()).Properties.Select(x => x.Name));
        Assert.Equal(DeleteBehavior.Restrict, Assert.Single(journalRecord.GetForeignKeys()).DeleteBehavior);
        Assert.Equal(typeof(Campaign), Assert.Single(journalRecord.GetForeignKeys()).PrincipalEntityType.ClrType);
        Assert.Equal(DeleteBehavior.Cascade, Assert.Single(journalParticipant.GetForeignKeys(), x => x.PrincipalEntityType.ClrType == typeof(JournalRecord)).DeleteBehavior);
        Assert.Equal(DeleteBehavior.Restrict, Assert.Single(journalParticipant.GetForeignKeys(), x => x.PrincipalEntityType.ClrType == typeof(CharacterMetadata)).DeleteBehavior);
        Assert.Contains(journalRecord.GetCheckConstraints(), x => x.Name == "CK_JournalRecord_Deadline");
        Assert.Contains(journalParticipant.GetCheckConstraints(), x => x.Name == "CK_JournalParticipant_Identity");
        Assert.Equal(DeleteBehavior.Restrict, Assert.Single(template.GetForeignKeys()).DeleteBehavior);
        Assert.Equal(new[] { nameof(TemplateMetadata.CampaignId) }, Assert.Single(template.GetForeignKeys()).Properties.Select(x => x.Name));
        Assert.Equal(DeleteBehavior.Restrict, Assert.Single(character.GetForeignKeys()).DeleteBehavior);
        Assert.Equal(new[] { nameof(CharacterMetadata.CampaignId) }, Assert.Single(character.GetForeignKeys()).Properties.Select(x => x.Name));
        Assert.Equal(2, assignment.GetForeignKeys().Count());
        Assert.All(assignment.GetForeignKeys(), x => Assert.Equal(DeleteBehavior.Restrict, x.DeleteBehavior));
        Assert.Contains(assignment.GetForeignKeys(), x => x.PrincipalEntityType.ClrType == typeof(CharacterMetadata) && x.Properties.Select(p => p.Name).SequenceEqual([nameof(CharacterAssignment.CampaignId), nameof(CharacterAssignment.CharacterId)]));
        Assert.Contains(assignment.GetForeignKeys(), x => x.PrincipalEntityType.ClrType == typeof(CampaignMember) && x.Properties.Select(p => p.Name).SequenceEqual([nameof(CharacterAssignment.CampaignId), nameof(CharacterAssignment.UserId)]));
        Assert.Equal(DeleteBehavior.Restrict, Assert.Single(formula.GetForeignKeys()).DeleteBehavior);
        Assert.Equal(new[] { nameof(FormulaMetadata.CampaignId) }, Assert.Single(formula.GetForeignKeys()).Properties.Select(x => x.Name));
        Assert.Equal(DeleteBehavior.Restrict, Assert.Single(view.GetForeignKeys()).DeleteBehavior);
        Assert.Equal(new[] { nameof(ViewMetadata.CampaignId) }, Assert.Single(view.GetForeignKeys()).Properties.Select(x => x.Name));
        Assert.Equal(DeleteBehavior.Restrict, Assert.Single(creature.GetForeignKeys()).DeleteBehavior);
        Assert.Equal(new[] { nameof(BestiaryCreature.CampaignId) }, Assert.Single(creature.GetForeignKeys()).Properties.Select(x => x.Name));
        Assert.Null(template.FindProperty("MetadataRevision"));
        Assert.Null(character.FindProperty("MetadataRevision"));
        Assert.Null(creature.FindProperty("MetadataRevision"));
        Assert.Null(assignment.FindProperty("MetadataRevision"));
        Assert.Null(formula.FindProperty("MetadataRevision"));
        Assert.Null(view.FindProperty("MetadataRevision"));

        AssertCatalogMappings<ItemCatalog>(model);
        AssertCatalogMappings<SkillCatalog>(model);
    }

    private static void AssertCatalogMappings<TCatalog>(IModel model) where TCatalog : ICatalogType
    {
        var definition = model.FindEntityType(typeof(CatalogEntry<TCatalog>))!;
        var local = model.FindEntityType(typeof(CharacterCatalogEntry<TCatalog>))!;
        Assert.Equal(new[] { nameof(CatalogEntry<TCatalog>.Id) }, definition.FindPrimaryKey()!.Properties.Select(x => x.Name));
        Assert.Equal(new[] { nameof(CatalogEntry<TCatalog>.CampaignId), nameof(CatalogEntry<TCatalog>.Id) }, definition.GetKeys().Single(x => !x.IsPrimaryKey()).Properties.Select(x => x.Name));
        Assert.Equal(new[] { nameof(CharacterCatalogEntry<TCatalog>.Id) }, local.FindPrimaryKey()!.Properties.Select(x => x.Name));
        Assert.Equal(new[] { nameof(CharacterCatalogEntry<TCatalog>.CampaignId), nameof(CharacterCatalogEntry<TCatalog>.CharacterId), nameof(CharacterCatalogEntry<TCatalog>.CatalogEntryId) }, local.GetIndexes().Single(x => x.Properties.Select(p => p.Name).SequenceEqual([nameof(CharacterCatalogEntry<TCatalog>.CampaignId), nameof(CharacterCatalogEntry<TCatalog>.CharacterId), nameof(CharacterCatalogEntry<TCatalog>.CatalogEntryId)])).Properties.Select(x => x.Name));
        Assert.Contains(local.GetIndexes(), x => x.Properties.Select(p => p.Name).SequenceEqual([nameof(CharacterCatalogEntry<TCatalog>.CampaignId), nameof(CharacterCatalogEntry<TCatalog>.CatalogEntryId)]));
        Assert.Contains(definition.GetIndexes(), x => x.Properties.Select(p => p.Name).SequenceEqual([nameof(CatalogEntry<TCatalog>.CampaignId)]));
        var definitionCampaignFk = Assert.Single(definition.GetForeignKeys());
        Assert.Equal(typeof(Campaign), definitionCampaignFk.PrincipalEntityType.ClrType);
        Assert.Equal(new[] { nameof(CatalogEntry<TCatalog>.CampaignId) }, definitionCampaignFk.Properties.Select(x => x.Name));
        Assert.Equal(DeleteBehavior.Restrict, definitionCampaignFk.DeleteBehavior);
        Assert.Equal(2, local.GetForeignKeys().Count());
        var definitionFk = Assert.Single(local.GetForeignKeys(), x => x.PrincipalEntityType.ClrType == typeof(CatalogEntry<TCatalog>));
        Assert.Equal(new[] { nameof(CharacterCatalogEntry<TCatalog>.CampaignId), nameof(CharacterCatalogEntry<TCatalog>.CatalogEntryId) }, definitionFk.Properties.Select(x => x.Name));
        Assert.Equal(DeleteBehavior.Restrict, definitionFk.DeleteBehavior);
        var characterFk = Assert.Single(local.GetForeignKeys(), x => x.PrincipalEntityType.ClrType == typeof(CharacterMetadata));
        Assert.Equal(new[] { nameof(CharacterCatalogEntry<TCatalog>.CampaignId), nameof(CharacterCatalogEntry<TCatalog>.CharacterId) }, characterFk.Properties.Select(x => x.Name));
        Assert.Equal(DeleteBehavior.Restrict, characterFk.DeleteBehavior);
        Assert.Equal("decimal(65,28)", local.FindProperty(nameof(CharacterCatalogEntry<TCatalog>.Quantity))!.GetColumnType());
        Assert.True(definition.FindProperty(nameof(CatalogEntry<TCatalog>.MetadataRevision))!.IsConcurrencyToken);
        Assert.True(local.FindProperty(nameof(CharacterCatalogEntry<TCatalog>.MetadataRevision))!.IsConcurrencyToken);
        Assert.Null(definition.FindProperty("Kind"));
        Assert.Null(local.FindProperty("Kind"));
    }

    private static CampaignDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<CampaignDbContext>()
            .UseMySql("Server=127.0.0.1;Database=unit_unused;User ID=unit_placeholder;", new MySqlServerVersion(new Version(8, 0, 36)))
            .Options;
        return new CampaignDbContext(options);
    }
}
