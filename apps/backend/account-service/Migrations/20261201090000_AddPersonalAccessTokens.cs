using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tdn.Accounts.Persistence;

namespace Tdn.Accounts.Migrations;

[DbContext(typeof(AccountsDbContext))]
[Migration("20261201090000_AddPersonalAccessTokens")]
public sealed class AddPersonalAccessTokens : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "personal_access_tokens",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "char(36)", nullable: false),
                AccountId = table.Column<int>(type: "int", nullable: false),
                Name = table.Column<string>(type: "longtext", nullable: false)
                    .Annotation("MySql:CharSet", "utf8mb4"),
                CreatedAt = table.Column<DateTimeOffset>(type: "datetime(6)", nullable: false),
                CampaignId = table.Column<int>(type: "int", nullable: true),
                Permissions = table.Column<string>(type: "json", nullable: false)
                    .Annotation("MySql:CharSet", "utf8mb4"),
                SecretHash = table.Column<string>(type: "char(64)", maxLength: 64, nullable: false, collation: "ascii_bin")
                    .Annotation("MySql:CharSet", "ascii")
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_personal_access_tokens", x => x.Id);
                table.ForeignKey("FK_personal_access_tokens_accounts_AccountId", x => x.AccountId, "accounts", "Id", onDelete: ReferentialAction.Cascade);
            })
            .Annotation("MySql:CharSet", "utf8mb4");
        migrationBuilder.CreateIndex("IX_personal_access_tokens_AccountId", "personal_access_tokens", "AccountId");
        migrationBuilder.CreateIndex("IX_personal_access_tokens_SecretHash", "personal_access_tokens", "SecretHash", unique: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.DropTable("personal_access_tokens");
}
