using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Persistence.Migrations;

[DbContext(typeof(CampaignDbContext))]
[Migration("20270101000100_CharactersAndGameSystem")]
public sealed class CharactersAndGameSystem : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "CampaignTemplate",
            columns: table => new
            {
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: false),
                Description = table.Column<string>(type: "longtext", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_CampaignTemplate", x => x.CampaignId);
                table.ForeignKey(
                    name: "FK_CampaignTemplate_Campaign_CampaignId",
                    column: x => x.CampaignId,
                    principalTable: "Campaign",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "Character",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: false),
                Description = table.Column<string>(type: "longtext", nullable: false),
                Importance = table.Column<int>(type: "int", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Character", x => x.Id);
                table.UniqueConstraint("AK_Character_CampaignId_Id", x => new { x.CampaignId, x.Id });
                table.ForeignKey(
                    name: "FK_Character_Campaign_CampaignId",
                    column: x => x.CampaignId,
                    principalTable: "Campaign",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "BestiaryCreature",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: false),
                Description = table.Column<string>(type: "longtext", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_BestiaryCreature", x => x.Id);
                table.UniqueConstraint("AK_BestiaryCreature_CampaignId_Id", x => new { x.CampaignId, x.Id });
                table.ForeignKey(
                    name: "FK_BestiaryCreature_Campaign_CampaignId",
                    column: x => x.CampaignId,
                    principalTable: "Campaign",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "Formula",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Formula", x => x.Id);
                table.ForeignKey(
                    name: "FK_Formula_Campaign_CampaignId",
                    column: x => x.CampaignId,
                    principalTable: "Campaign",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "View",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_View", x => x.Id);
                table.ForeignKey(
                    name: "FK_View_Campaign_CampaignId",
                    column: x => x.CampaignId,
                    principalTable: "Campaign",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "CharacterAssignment",
            columns: table => new
            {
                CampaignId = table.Column<int>(type: "int", nullable: false),
                CharacterId = table.Column<Guid>(type: "char(36)", nullable: false),
                UserId = table.Column<int>(type: "int", nullable: false),
                CanWrite = table.Column<bool>(type: "tinyint(1)", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_CharacterAssignment", x => new { x.CampaignId, x.CharacterId, x.UserId });
                table.ForeignKey(
                    name: "FK_CharacterAssignment_Character_CampaignId_CharacterId",
                    columns: x => new { x.CampaignId, x.CharacterId },
                    principalTable: "Character",
                    principalColumns: new[] { "CampaignId", "Id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_CharacterAssignment_CampaignMember_CampaignId_UserId",
                    columns: x => new { x.CampaignId, x.UserId },
                    principalTable: "CampaignMember",
                    principalColumns: new[] { "CampaignId", "UserId" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex("IX_CharacterAssignment_CampaignId_UserId", "CharacterAssignment", new[] { "CampaignId", "UserId" });
        migrationBuilder.CreateIndex("IX_Formula_CampaignId", "Formula", "CampaignId");
        migrationBuilder.CreateIndex("IX_View_CampaignId", "View", "CampaignId");
    }

    protected override void Down(MigrationBuilder migrationBuilder) =>
        throw new NotSupportedException("Migrated owner data cannot be reverted automatically.");

    protected override void BuildTargetModel(ModelBuilder modelBuilder) =>
        CharactersAndGameSystemModel.BuildModel(modelBuilder);
}
