using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Persistence.Migrations;

[DbContext(typeof(CampaignDbContext))]
[Migration("20261231000100_WorldSystemMaterials")]
public sealed class WorldSystemMaterials : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        CreateMaterial(migrationBuilder, "WorldMaterial");
        CreateMaterial(migrationBuilder, "SystemMaterial");
    }

    protected override void Down(MigrationBuilder migrationBuilder) =>
        throw new NotSupportedException("Migrated material data cannot be reverted automatically.");

    protected override void BuildTargetModel(ModelBuilder modelBuilder) =>
        WorldSystemMaterialsModel.BuildModel(modelBuilder);

    private static void CreateMaterial(MigrationBuilder migrationBuilder, string tableName)
    {
        migrationBuilder.CreateTable(
            name: tableName,
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Title = table.Column<string>(type: "longtext", nullable: false),
                Description = table.Column<string>(type: "longtext", nullable: false),
                TypeKey = table.Column<string>(type: "longtext", nullable: true),
                Tags = table.Column<string>(type: "json", nullable: false),
                IsPublic = table.Column<bool>(type: "tinyint(1)", nullable: false, defaultValue: false)
            },
            constraints: table =>
            {
                table.PrimaryKey($"PK_{tableName}", row => row.Id);
                table.ForeignKey(
                    name: $"FK_{tableName}_Campaign_CampaignId",
                    column: row => row.CampaignId,
                    principalTable: "Campaign",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex(
            name: $"IX_{tableName}_CampaignId_IsPublic",
            table: tableName,
            columns: new[] { "CampaignId", "IsPublic" });
    }
}
