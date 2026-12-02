using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Persistence.Migrations;

[DbContext(typeof(CampaignDbContext))]
[Migration("20261202000100_WorldMaterialScopes")]
public sealed class WorldMaterialScopes : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "Scope",
            table: "WorldMaterials",
            type: "varchar(32)",
            nullable: false,
            defaultValue: "world");
        migrationBuilder.DropIndex(name: "IX_WorldMaterials_CampaignId_Kind", table: "WorldMaterials");
        migrationBuilder.CreateIndex(
            name: "IX_WorldMaterials_CampaignId_Scope_Kind",
            table: "WorldMaterials",
            columns: new[] { "CampaignId", "Scope", "Kind" });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(name: "IX_WorldMaterials_CampaignId_Scope_Kind", table: "WorldMaterials");
        migrationBuilder.DropColumn(name: "Scope", table: "WorldMaterials");
        migrationBuilder.CreateIndex(
            name: "IX_WorldMaterials_CampaignId_Kind",
            table: "WorldMaterials",
            columns: new[] { "CampaignId", "Kind" });
    }
}
