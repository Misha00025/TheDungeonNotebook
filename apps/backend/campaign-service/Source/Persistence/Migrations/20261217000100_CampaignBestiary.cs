using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Catalog;

namespace Tdn.Campaigns.Persistence.Migrations;

[DbContext(typeof(CampaignDbContext))]
[Migration("20261217000100_CampaignBestiary")]
public sealed class CampaignBestiary : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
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
                table.ForeignKey("FK_BestiaryCreatures_Campaigns_CampaignId", x => x.CampaignId, "Campaigns", "Id", onDelete: ReferentialAction.Restrict);
            });
        CreateItemChoices(migrationBuilder);
        CreateSkillChoices(migrationBuilder);
    }

    private static void CreateItemChoices(MigrationBuilder migrationBuilder)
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
            constraints: constraints =>
            {
                constraints.PrimaryKey("PK_BestiaryItemChoices", x => x.Id);
                constraints.CheckConstraint("CK_BestiaryItemChoices_MetadataRevision", "MetadataRevision >= 1");
                constraints.ForeignKey("FK_BestiaryItemChoices_BestiaryCreatures_CampaignId_CreatureId", x => new { x.CampaignId, x.CreatureId }, "BestiaryCreatures", new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Restrict);
                constraints.ForeignKey("FK_BestiaryItemChoices_ItemDefinitions_CampaignId_CatalogEntryId", x => new { x.CampaignId, x.CatalogEntryId }, "ItemDefinitions", new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Restrict);
            });
        migrationBuilder.CreateIndex("IX_BestiaryItemChoices_CampaignId_CreatureId", "BestiaryItemChoices", new[] { "CampaignId", "CreatureId" });
        migrationBuilder.CreateIndex("IX_BestiaryItemChoices_CampaignId_CatalogEntryId", "BestiaryItemChoices", new[] { "CampaignId", "CatalogEntryId" });
    }

    private static void CreateSkillChoices(MigrationBuilder migrationBuilder)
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
            constraints: constraints =>
            {
                constraints.PrimaryKey("PK_BestiarySkillChoices", x => x.Id);
                constraints.CheckConstraint("CK_BestiarySkillChoices_MetadataRevision", "MetadataRevision >= 1");
                constraints.ForeignKey("FK_BestiarySkillChoices_BestiaryCreatures_CampaignId_CreatureId", x => new { x.CampaignId, x.CreatureId }, "BestiaryCreatures", new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Restrict);
                constraints.ForeignKey("FK_BestiarySkillChoices_SkillDefinitions_CampaignId_CatalogEntryId", x => new { x.CampaignId, x.CatalogEntryId }, "SkillDefinitions", new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Restrict);
            });
        migrationBuilder.CreateIndex("IX_BestiarySkillChoices_CampaignId_CreatureId", "BestiarySkillChoices", new[] { "CampaignId", "CreatureId" });
        migrationBuilder.CreateIndex("IX_BestiarySkillChoices_CampaignId_CatalogEntryId", "BestiarySkillChoices", new[] { "CampaignId", "CatalogEntryId" });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable("BestiaryItemChoices");
        migrationBuilder.DropTable("BestiarySkillChoices");
        migrationBuilder.DropTable("BestiaryCreatures");
    }
}
