using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Persistence.Migrations;

[DbContext(typeof(CampaignDbContext))]
[Migration("20261218000400_JournalDeadlines")]
public sealed class JournalDeadlines : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<int>("DeadlineYear", "JournalRecords", "int", nullable: true);
        migrationBuilder.AddColumn<int>("DeadlineMonth", "JournalRecords", "int", nullable: true);
        migrationBuilder.AddColumn<int>("DeadlineDay", "JournalRecords", "int", nullable: true);
        migrationBuilder.AddColumn<string>("HistoricalDeadline", "JournalRecords", "longtext", nullable: true);
        migrationBuilder.AddCheckConstraint(
            name: "CK_JournalRecords_Deadline",
            table: "JournalRecords",
            sql: "((DeadlineYear IS NULL AND DeadlineMonth IS NULL AND DeadlineDay IS NULL) OR (DeadlineYear IS NOT NULL AND DeadlineMonth IS NOT NULL AND DeadlineDay IS NOT NULL)) AND NOT (DeadlineYear IS NOT NULL AND HistoricalDeadline IS NOT NULL)");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint("CK_JournalRecords_Deadline", "JournalRecords");
        migrationBuilder.DropColumn("DeadlineYear", "JournalRecords");
        migrationBuilder.DropColumn("DeadlineMonth", "JournalRecords");
        migrationBuilder.DropColumn("DeadlineDay", "JournalRecords");
        migrationBuilder.DropColumn("HistoricalDeadline", "JournalRecords");
    }
}
