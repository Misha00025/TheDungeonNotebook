using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Persistence.Migrations;

[DbContext(typeof(CampaignDbContext))]
[Migration("20261229000100_CampaignCalendarJournal")]
public sealed class CampaignCalendarJournal : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) =>
        CampaignDbContextModelSnapshot.BuildFrozenModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "Campaign",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("MySql:ValueGenerationStrategy", Microsoft.EntityFrameworkCore.Metadata.MySqlValueGenerationStrategy.IdentityColumn),
                Name = table.Column<string>(type: "longtext", nullable: false)
            },
            constraints: table => table.PrimaryKey("PK_Campaign", x => x.Id));

        migrationBuilder.CreateTable(
            name: "CampaignMember",
            columns: table => new
            {
                CampaignId = table.Column<int>(type: "int", nullable: false),
                UserId = table.Column<int>(type: "int", nullable: false),
                IsAdmin = table.Column<bool>(type: "tinyint(1)", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_CampaignMember", x => new { x.CampaignId, x.UserId });
                table.ForeignKey("FK_CampaignMember_Campaign_CampaignId", x => x.CampaignId, "Campaign", "Id", onDelete: ReferentialAction.Restrict);
            });
        migrationBuilder.CreateIndex("IX_CampaignMember_UserId", "CampaignMember", "UserId");

        migrationBuilder.CreateTable(
            name: "CampaignTemplates",
            columns: table => new
            {
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: false),
                MetadataRevision = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_CampaignTemplates", x => x.CampaignId);
                table.CheckConstraint("CK_CampaignTemplates_MetadataRevision", "MetadataRevision >= 1");
                table.ForeignKey("FK_CampaignTemplates_Campaign_CampaignId", x => x.CampaignId, "Campaign", "Id", onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "CharacterMetadata",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: false),
                Importance = table.Column<int>(type: "int", nullable: false),
                MetadataRevision = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_CharacterMetadata", x => x.Id);
                table.UniqueConstraint("AK_CharacterMetadata_CampaignId_Id", x => new { x.CampaignId, x.Id });
                table.CheckConstraint("CK_CharacterMetadata_MetadataRevision", "MetadataRevision >= 1");
                table.ForeignKey("FK_CharacterMetadata_Campaign_CampaignId", x => x.CampaignId, "Campaign", "Id", onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "BestiaryCreatures",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: false),
                MetadataRevision = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_BestiaryCreatures", x => x.Id);
                table.UniqueConstraint("AK_BestiaryCreatures_CampaignId_Id", x => new { x.CampaignId, x.Id });
                table.CheckConstraint("CK_BestiaryCreatures_MetadataRevision", "MetadataRevision >= 1");
                table.ForeignKey("FK_BestiaryCreatures_Campaign_CampaignId", x => x.CampaignId, "Campaign", "Id", onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "FormulaMetadata",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: false),
                MetadataRevision = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_FormulaMetadata", x => x.Id);
                table.UniqueConstraint("AK_FormulaMetadata_CampaignId_Id", x => new { x.CampaignId, x.Id });
                table.CheckConstraint("CK_FormulaMetadata_MetadataRevision", "MetadataRevision >= 1");
                table.ForeignKey("FK_FormulaMetadata_Campaign_CampaignId", x => x.CampaignId, "Campaign", "Id", onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "ViewMetadata",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: false),
                MetadataRevision = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_ViewMetadata", x => x.Id);
                table.UniqueConstraint("AK_ViewMetadata_CampaignId_Id", x => new { x.CampaignId, x.Id });
                table.CheckConstraint("CK_ViewMetadata_MetadataRevision", "MetadataRevision >= 1");
                table.ForeignKey("FK_ViewMetadata_Campaign_CampaignId", x => x.CampaignId, "Campaign", "Id", onDelete: ReferentialAction.Restrict);
            });

        CreateCatalogDefinition(migrationBuilder, "ItemDefinitions");
        CreateCatalogDefinition(migrationBuilder, "SkillDefinitions");

        migrationBuilder.CreateTable(
            name: "WorldMaterials",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Kind = table.Column<string>(type: "varchar(32)", nullable: false),
                Scope = table.Column<string>(type: "varchar(32)", nullable: false, defaultValue: "world"),
                Title = table.Column<string>(type: "longtext", nullable: false),
                Description = table.Column<string>(type: "longtext", nullable: false),
                Tags = table.Column<string>(type: "longtext", nullable: false),
                IsPublished = table.Column<bool>(type: "tinyint(1)", nullable: false, defaultValue: false),
                MetadataRevision = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_WorldMaterials", x => x.Id);
                table.UniqueConstraint("AK_WorldMaterials_CampaignId_Id", x => new { x.CampaignId, x.Id });
                table.CheckConstraint("CK_WorldMaterials_MetadataRevision", "MetadataRevision >= 1");
                table.ForeignKey("FK_WorldMaterials_Campaign_CampaignId", x => x.CampaignId, "Campaign", "Id", onDelete: ReferentialAction.Restrict);
            });
        migrationBuilder.CreateIndex("IX_WorldMaterials_CampaignId_Scope_Kind", "WorldMaterials", new[] { "CampaignId", "Scope", "Kind" });

        migrationBuilder.CreateTable(
            name: "JournalRecord",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                AuthorType = table.Column<int>(type: "int", nullable: false),
                AuthorId = table.Column<int>(type: "int", nullable: false),
                Kind = table.Column<int>(type: "int", nullable: false),
                Title = table.Column<string>(type: "longtext", nullable: false),
                Closed = table.Column<bool>(type: "tinyint(1)", nullable: false),
                DeadlineYear = table.Column<int>(type: "int", nullable: true),
                DeadlineMonth = table.Column<int>(type: "int", nullable: true),
                DeadlineDay = table.Column<int>(type: "int", nullable: true),
                HistoricalDeadline = table.Column<string>(type: "longtext", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_JournalRecord", x => x.Id);
                table.UniqueConstraint("AK_JournalRecord_CampaignId_Id", x => new { x.CampaignId, x.Id });
                table.CheckConstraint("CK_JournalRecord_Deadline", "((DeadlineYear IS NULL AND DeadlineMonth IS NULL AND DeadlineDay IS NULL) OR (DeadlineYear IS NOT NULL AND DeadlineMonth IS NOT NULL AND DeadlineDay IS NOT NULL)) AND NOT (DeadlineYear IS NOT NULL AND HistoricalDeadline IS NOT NULL)");
                table.ForeignKey("FK_JournalRecord_Campaign_CampaignId", x => x.CampaignId, "Campaign", "Id", onDelete: ReferentialAction.Restrict);
            });
        migrationBuilder.CreateIndex("IX_JournalRecord_CampaignId_Kind_Closed", "JournalRecord", new[] { "CampaignId", "Kind", "Closed" });
        migrationBuilder.CreateIndex("IX_JournalRecord_CampaignId_DeadlineYear_DeadlineMonth", "JournalRecord", new[] { "CampaignId", "DeadlineYear", "DeadlineMonth" });

        migrationBuilder.CreateTable(
            name: "CharacterAssignments",
            columns: table => new
            {
                CampaignId = table.Column<int>(type: "int", nullable: false),
                CharacterId = table.Column<Guid>(type: "char(36)", nullable: false),
                UserId = table.Column<int>(type: "int", nullable: false),
                CanWrite = table.Column<bool>(type: "tinyint(1)", nullable: false),
                MetadataRevision = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_CharacterAssignments", x => new { x.CampaignId, x.CharacterId, x.UserId });
                table.CheckConstraint("CK_CharacterAssignments_MetadataRevision", "MetadataRevision >= 1");
                table.ForeignKey("FK_CharacterAssignments_CharacterMetadata_CampaignId_CharacterId", x => new { x.CampaignId, x.CharacterId }, "CharacterMetadata", new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Restrict);
                table.ForeignKey("FK_CharacterAssignments_CampaignMember_CampaignId_UserId", x => new { x.CampaignId, x.UserId }, "CampaignMember", new[] { "CampaignId", "UserId" }, onDelete: ReferentialAction.Restrict);
            });
        migrationBuilder.CreateIndex("IX_CharacterAssignments_CampaignId_UserId", "CharacterAssignments", new[] { "CampaignId", "UserId" });

        CreateCatalogEntry(migrationBuilder, "CharacterItems", "ItemDefinitions");
        CreateCatalogEntry(migrationBuilder, "CharacterSkills", "SkillDefinitions");
        CreateBestiaryItemChoice(migrationBuilder);
        CreateBestiarySkillChoice(migrationBuilder);

        migrationBuilder.CreateTable(
            name: "JournalParticipant",
            columns: table => new
            {
                CampaignId = table.Column<int>(type: "int", nullable: false),
                RecordId = table.Column<Guid>(type: "char(36)", nullable: false),
                Side = table.Column<int>(type: "int", nullable: false),
                Position = table.Column<int>(type: "int", nullable: false),
                CharacterId = table.Column<Guid>(type: "char(36)", nullable: true),
                Name = table.Column<string>(type: "longtext", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_JournalParticipant", x => new { x.CampaignId, x.RecordId, x.Side, x.Position });
                table.CheckConstraint("CK_JournalParticipant_Identity", "(CharacterId IS NULL AND Name IS NOT NULL AND Name <> '') OR (CharacterId IS NOT NULL AND Name IS NULL)");
                table.ForeignKey("FK_JournalParticipant_JournalRecord_CampaignId_RecordId", x => new { x.CampaignId, x.RecordId }, "JournalRecord", new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Cascade);
                table.ForeignKey("FK_JournalParticipant_CharacterMetadata_CampaignId_CharacterId", x => new { x.CampaignId, x.CharacterId }, "CharacterMetadata", new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Restrict);
            });
        migrationBuilder.CreateIndex("IX_JournalParticipant_CampaignId_CharacterId_RecordId", "JournalParticipant", new[] { "CampaignId", "CharacterId", "RecordId" });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable("BestiaryItemChoices");
        migrationBuilder.DropTable("BestiarySkillChoices");
        migrationBuilder.DropTable("CharacterItems");
        migrationBuilder.DropTable("CharacterSkills");
        migrationBuilder.DropTable("JournalParticipant");
        migrationBuilder.DropTable("CharacterAssignments");
        migrationBuilder.DropTable("JournalRecord");
        migrationBuilder.DropTable("WorldMaterials");
        migrationBuilder.DropTable("BestiaryCreatures");
        migrationBuilder.DropTable("FormulaMetadata");
        migrationBuilder.DropTable("ViewMetadata");
        migrationBuilder.DropTable("ItemDefinitions");
        migrationBuilder.DropTable("SkillDefinitions");
        migrationBuilder.DropTable("CharacterMetadata");
        migrationBuilder.DropTable("CampaignTemplates");
        migrationBuilder.DropTable("CampaignMember");
        migrationBuilder.DropTable("Campaign");
    }

    private static void CreateCatalogDefinition(MigrationBuilder migrationBuilder, string name)
    {
        migrationBuilder.CreateTable(
            name: name,
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: false),
                CreatorUserId = table.Column<int>(type: "int", nullable: true),
                IsHidden = table.Column<bool>(type: "tinyint(1)", nullable: false),
                QuantityUnit = table.Column<int>(type: "int", nullable: true),
                AllowNegative = table.Column<bool>(type: "tinyint(1)", nullable: false),
                MetadataRevision = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey($"PK_{name}", x => x.Id);
                table.UniqueConstraint($"AK_{name}_CampaignId_Id", x => new { x.CampaignId, x.Id });
                table.CheckConstraint($"CK_{name}_MetadataRevision", "MetadataRevision >= 1");
                table.ForeignKey($"FK_{name}_Campaign_CampaignId", x => x.CampaignId, "Campaign", "Id", onDelete: ReferentialAction.Restrict);
            });
        migrationBuilder.CreateIndex($"IX_{name}_CampaignId", name, "CampaignId");
    }

    private static void CreateCatalogEntry(MigrationBuilder migrationBuilder, string name, string definitions)
    {
        migrationBuilder.CreateTable(
            name: name,
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                CharacterId = table.Column<Guid>(type: "char(36)", nullable: false),
                CatalogEntryId = table.Column<Guid>(type: "char(36)", nullable: false),
                Quantity = table.Column<decimal>(type: "decimal(65,28)", nullable: true),
                MetadataRevision = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey($"PK_{name}", x => x.Id);
                table.CheckConstraint($"CK_{name}_MetadataRevision", "MetadataRevision >= 1");
                table.ForeignKey($"FK_{name}_CharacterMetadata_CampaignId_CharacterId", x => new { x.CampaignId, x.CharacterId }, "CharacterMetadata", new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Restrict);
                table.ForeignKey($"FK_{name}_{definitions}_CampaignId_CatalogEntryId", x => new { x.CampaignId, x.CatalogEntryId }, definitions, new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Restrict);
            });
        migrationBuilder.CreateIndex($"IX_{name}_CampaignId_CharacterId_CatalogEntryId", name, new[] { "CampaignId", "CharacterId", "CatalogEntryId" });
        migrationBuilder.CreateIndex($"IX_{name}_CampaignId_CatalogEntryId", name, new[] { "CampaignId", "CatalogEntryId" });
    }

    private static void CreateBestiaryItemChoice(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "BestiaryItemChoices",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                CreatureId = table.Column<Guid>(type: "char(36)", nullable: false),
                CatalogEntryId = table.Column<Guid>(type: "char(36)", nullable: false),
                Quantity = table.Column<decimal>(type: "decimal(65,28)", nullable: true),
                Chance = table.Column<double>(type: "double", nullable: true),
                MetadataRevision = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_BestiaryItemChoices", x => x.Id);
                table.CheckConstraint("CK_BestiaryItemChoices_MetadataRevision", "MetadataRevision >= 1");
                table.ForeignKey("FK_BestiaryItemChoices_BestiaryCreatures_CampaignId_CreatureId", x => new { x.CampaignId, x.CreatureId }, "BestiaryCreatures", new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Restrict);
                table.ForeignKey("FK_BestiaryItemChoices_ItemDefinitions_CampaignId_CatalogEntryId", x => new { x.CampaignId, x.CatalogEntryId }, "ItemDefinitions", new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Restrict);
            });
        migrationBuilder.CreateIndex("IX_BestiaryItemChoices_CampaignId_CreatureId", "BestiaryItemChoices", new[] { "CampaignId", "CreatureId" });
        migrationBuilder.CreateIndex("IX_BestiaryItemChoices_CampaignId_CatalogEntryId", "BestiaryItemChoices", new[] { "CampaignId", "CatalogEntryId" });
    }

    private static void CreateBestiarySkillChoice(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "BestiarySkillChoices",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                CreatureId = table.Column<Guid>(type: "char(36)", nullable: false),
                CatalogEntryId = table.Column<Guid>(type: "char(36)", nullable: false),
                Chance = table.Column<double>(type: "double", nullable: true),
                MetadataRevision = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_BestiarySkillChoices", x => x.Id);
                table.CheckConstraint("CK_BestiarySkillChoices_MetadataRevision", "MetadataRevision >= 1");
                table.ForeignKey("FK_BestiarySkillChoices_BestiaryCreatures_CampaignId_CreatureId", x => new { x.CampaignId, x.CreatureId }, "BestiaryCreatures", new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Restrict);
                table.ForeignKey("FK_BestiarySkillChoices_SkillDefinitions_CampaignId_CatalogEntryId", x => new { x.CampaignId, x.CatalogEntryId }, "SkillDefinitions", new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Restrict);
            });
        migrationBuilder.CreateIndex("IX_BestiarySkillChoices_CampaignId_CreatureId", "BestiarySkillChoices", new[] { "CampaignId", "CreatureId" });
        migrationBuilder.CreateIndex("IX_BestiarySkillChoices_CampaignId_CatalogEntryId", "BestiarySkillChoices", new[] { "CampaignId", "CatalogEntryId" });
    }
}
