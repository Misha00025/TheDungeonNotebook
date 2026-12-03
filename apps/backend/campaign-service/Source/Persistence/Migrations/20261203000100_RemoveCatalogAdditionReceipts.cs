using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Persistence.Migrations;

[DbContext(typeof(CampaignDbContext))]
[Migration("20261203000100_RemoveCatalogAdditionReceipts")]
public sealed class RemoveCatalogAdditionReceipts : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "ItemAdditionReceipts");
        migrationBuilder.DropTable(name: "SkillAdditionReceipts");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        CreateReceiptTable(migrationBuilder, "ItemAdditionReceipts");
        CreateReceiptTable(migrationBuilder, "SkillAdditionReceipts");
    }

    private static void CreateReceiptTable(MigrationBuilder migrationBuilder, string name)
    {
        migrationBuilder.CreateTable(
            name: name,
            columns: table => new
            {
                CampaignId = table.Column<int>(type: "int", nullable: false),
                CharacterId = table.Column<Guid>(type: "char(36)", nullable: false),
                RequestId = table.Column<Guid>(type: "char(36)", nullable: false),
                EntryId = table.Column<Guid>(type: "char(36)", nullable: false),
                CatalogEntryId = table.Column<Guid>(type: "char(36)", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey($"PK_{name}", x => new { x.CampaignId, x.CharacterId, x.RequestId });
                table.ForeignKey(
                    $"FK_{name}_CharacterMetadata_CampaignId_CharacterId",
                    x => new { x.CampaignId, x.CharacterId },
                    "CharacterMetadata",
                    new[] { "CampaignId", "Id" },
                    onDelete: ReferentialAction.Restrict);
            });
    }
}
