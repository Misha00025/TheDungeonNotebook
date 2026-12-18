using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Persistence.Migrations;

[DbContext(typeof(CampaignDbContext))]
[Migration("20261218000100_CampaignCalendars")]
public sealed class CampaignCalendars : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<long>(
            name: "CalendarRevision",
            table: "Campaigns",
            type: "bigint",
            nullable: false,
            defaultValue: 0L);
        migrationBuilder.AddCheckConstraint(
            name: "CK_Campaigns_CalendarRevision",
            table: "Campaigns",
            sql: "CalendarRevision >= 0");

        migrationBuilder.CreateTable(
            name: "CampaignCalendars",
            columns: table => new
            {
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Revision = table.Column<long>(type: "bigint", nullable: false),
                RulesJson = table.Column<string>(type: "longtext", nullable: false),
                CurrentYear = table.Column<int>(type: "int", nullable: false),
                CurrentMonth = table.Column<int>(type: "int", nullable: false),
                CurrentDay = table.Column<int>(type: "int", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_CampaignCalendars", x => x.CampaignId);
                table.CheckConstraint("CK_CampaignCalendars_Revision", "Revision >= 1");
                table.ForeignKey("FK_CampaignCalendars_Campaigns_CampaignId", x => x.CampaignId, "Campaigns", "Id", onDelete: ReferentialAction.Cascade);
            });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable("CampaignCalendars");
        migrationBuilder.DropCheckConstraint(name: "CK_Campaigns_CalendarRevision", table: "Campaigns");
        migrationBuilder.DropColumn(name: "CalendarRevision", table: "Campaigns");
    }
}
