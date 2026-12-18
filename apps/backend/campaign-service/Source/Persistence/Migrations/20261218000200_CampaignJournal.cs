using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Persistence.Migrations;

[DbContext(typeof(CampaignDbContext))]
[Migration("20261218000200_CampaignJournal")]
public sealed class CampaignJournal : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "JournalRecords",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: false),
                AuthorType = table.Column<int>(type: "int", nullable: false),
                AuthorId = table.Column<int>(type: "int", nullable: false),
                Kind = table.Column<int>(type: "int", nullable: false),
                Title = table.Column<string>(type: "longtext", nullable: false),
                Description = table.Column<string>(type: "longtext", nullable: false),
                Closed = table.Column<bool>(type: "tinyint(1)", nullable: false),
                Revision = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_JournalRecords", x => x.Id);
                table.UniqueConstraint("AK_JournalRecords_CampaignId_Id", x => new { x.CampaignId, x.Id });
                table.CheckConstraint("CK_JournalRecords_Revision", "Revision >= 1");
                table.ForeignKey("FK_JournalRecords_Campaigns_CampaignId", x => x.CampaignId, "Campaigns", "Id", onDelete: ReferentialAction.Restrict);
            });
        migrationBuilder.CreateIndex("IX_JournalRecords_CampaignId_Kind_Closed", "JournalRecords", new[] { "CampaignId", "Kind", "Closed" });
        migrationBuilder.CreateTable(
            name: "JournalParticipants",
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
                table.PrimaryKey("PK_JournalParticipants", x => new { x.CampaignId, x.RecordId, x.Side, x.Position });
                table.CheckConstraint("CK_JournalParticipants_Identity", "(CharacterId IS NULL AND Name IS NOT NULL) OR (CharacterId IS NOT NULL AND Name IS NULL)");
                table.ForeignKey("FK_JournalParticipants_JournalRecords_CampaignId_RecordId", x => new { x.CampaignId, x.RecordId }, "JournalRecords", new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Cascade);
                table.ForeignKey("FK_JournalParticipants_CharacterMetadata_CampaignId_CharacterId", x => new { x.CampaignId, x.CharacterId }, "CharacterMetadata", new[] { "CampaignId", "Id" }, onDelete: ReferentialAction.Restrict);
            });
        migrationBuilder.CreateIndex("IX_JournalParticipants_CampaignId_Side_Position", "JournalParticipants", new[] { "CampaignId", "Side", "Position" });
        migrationBuilder.CreateIndex("IX_JournalParticipants_CampaignId_CharacterId_RecordId", "JournalParticipants", new[] { "CampaignId", "CharacterId", "RecordId" });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable("JournalParticipants");
        migrationBuilder.DropTable("JournalRecords");
    }
}
