using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Tdn.Accounts.Persistence;

namespace Tdn.Accounts.Migrations;

[DbContext(typeof(AccountsDbContext))]
[Migration("20261202090000_RenameSheetPatPermissions")]
public sealed class RenameSheetPatPermissions : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
            UPDATE personal_access_tokens AS token
            JOIN (
                SELECT distinct_permissions.Id, JSON_ARRAYAGG(distinct_permissions.permission) AS Permissions
                FROM (
                    SELECT normalized.Id, normalized.permission
                    FROM (
                        SELECT source.Id,
                               CAST(CASE expanded.permission
                                   WHEN 'sheet.read' THEN 'system.read'
                                   WHEN 'sheet.create' THEN 'system.create'
                                   WHEN 'sheet.update' THEN 'system.update'
                                   WHEN 'sheet.delete' THEN 'system.delete'
                                   ELSE expanded.permission
                               END AS CHAR(128) CHARACTER SET utf8mb4) COLLATE utf8mb4_bin AS permission
                    FROM personal_access_tokens AS source
                    JOIN JSON_TABLE(source.Permissions, '$[*]' COLUMNS (
                        permission VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin PATH '$'
                    )) AS expanded
                    ) AS normalized
                    GROUP BY normalized.Id, normalized.permission
                ) AS distinct_permissions
                GROUP BY distinct_permissions.Id
            ) AS migrated ON migrated.Id = token.Id
            SET token.Permissions = migrated.Permissions
            WHERE JSON_OVERLAPS(token.Permissions, JSON_ARRAY('sheet.read', 'sheet.create', 'sheet.update', 'sheet.delete'))
            """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
            UPDATE personal_access_tokens AS token
            JOIN (
                SELECT distinct_permissions.Id, JSON_ARRAYAGG(distinct_permissions.permission) AS Permissions
                FROM (
                    SELECT normalized.Id, normalized.permission
                    FROM (
                        SELECT source.Id,
                               CAST(CASE expanded.permission
                                   WHEN 'system.read' THEN 'sheet.read'
                                   WHEN 'system.create' THEN 'sheet.create'
                                   WHEN 'system.update' THEN 'sheet.update'
                                   WHEN 'system.delete' THEN 'sheet.delete'
                                   ELSE expanded.permission
                               END AS CHAR(128) CHARACTER SET utf8mb4) COLLATE utf8mb4_bin AS permission
                    FROM personal_access_tokens AS source
                    JOIN JSON_TABLE(source.Permissions, '$[*]' COLUMNS (
                        permission VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin PATH '$'
                    )) AS expanded
                    ) AS normalized
                    GROUP BY normalized.Id, normalized.permission
                ) AS distinct_permissions
                GROUP BY distinct_permissions.Id
            ) AS migrated ON migrated.Id = token.Id
            SET token.Permissions = migrated.Permissions
            WHERE JSON_OVERLAPS(token.Permissions, JSON_ARRAY('system.read', 'system.create', 'system.update', 'system.delete'))
            """);
}
