using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Persistence.Migrations;

[DbContext(typeof(CampaignDbContext))]
[Migration("20261218000300_JournalStatuses")]
public sealed class JournalStatuses : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "JournalStatuses",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: false),
                Revision = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_JournalStatuses", x => x.Id);
                table.UniqueConstraint("AK_JournalStatuses_CampaignId_Id", x => new { x.CampaignId, x.Id });
                table.CheckConstraint("CK_JournalStatuses_Revision", "Revision >= 1");
                table.ForeignKey("FK_JournalStatuses_Campaigns_CampaignId", x => x.CampaignId, "Campaigns", "Id", onDelete: ReferentialAction.Restrict);
            });
        migrationBuilder.CreateIndex("IX_JournalStatuses_CampaignId", "JournalStatuses", "CampaignId");
        migrationBuilder.AddColumn<Guid>(
            name: "StatusId",
            table: "JournalRecords",
            type: "char(36)",
            nullable: true);
        migrationBuilder.CreateIndex("IX_JournalRecords_CampaignId_StatusId", "JournalRecords", new[] { "CampaignId", "StatusId" });
        migrationBuilder.AddForeignKey(
            name: "FK_JournalRecords_JournalStatuses_CampaignId_StatusId",
            table: "JournalRecords",
            columns: new[] { "CampaignId", "StatusId" },
            principalTable: "JournalStatuses",
            principalColumns: new[] { "CampaignId", "Id" },
            onDelete: ReferentialAction.Restrict);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey("FK_JournalRecords_JournalStatuses_CampaignId_StatusId", "JournalRecords");
        migrationBuilder.DropIndex("IX_JournalRecords_CampaignId_StatusId", "JournalRecords");
        migrationBuilder.DropColumn("StatusId", "JournalRecords");
        migrationBuilder.DropTable("JournalStatuses");
    }
}
