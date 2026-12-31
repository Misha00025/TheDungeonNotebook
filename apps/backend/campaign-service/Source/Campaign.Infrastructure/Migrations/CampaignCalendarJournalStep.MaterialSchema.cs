using Microsoft.EntityFrameworkCore.Migrations.Operations;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed partial class CampaignCalendarJournalStep
{
    internal async Task ValidateWorldMaterialsTableShapeAsync(CancellationToken cancellationToken)
    {
        var table = GetUpOperations().OfType<CreateTableOperation>()
            .SingleOrDefault(item => item.Name == "WorldMaterials")
            ?? throw Diagnostic("WorldMaterials table", "The frozen source table is unavailable.");
        var indexes = GetUpOperations().OfType<CreateIndexOperation>()
            .Where(item => item.Table == "WorldMaterials")
            .Select(IndexShape.From)
            .ToArray();
        await ValidateTableAsync(
            table,
            indexes,
            await ReadSchemaDefaultsAsync(cancellationToken),
            true,
            true,
            cancellationToken);
    }

    internal async Task ValidateMaterialTargetTableShapeAsync(
        CreateTableOperation table,
        IReadOnlyList<CreateIndexOperation> indexes,
        bool requireComplete,
        CancellationToken cancellationToken)
    {
        await ValidateTableAsync(
            table,
            indexes.Select(IndexShape.From).ToArray(),
            await ReadSchemaDefaultsAsync(cancellationToken),
            false,
            requireComplete,
            cancellationToken);
    }

    internal async Task<bool> HasMaterialIndexShapeAsync(
        string tableName,
        CreateIndexOperation operation,
        CancellationToken cancellationToken) =>
        await HasIndexShapeAsync(tableName, IndexShape.From(operation), cancellationToken);

    internal async Task<string?> GetWorldMaterialsCampaignForeignKeyNameAsync(
        bool allowMissing,
        CancellationToken cancellationToken)
    {
        var expected = GetCampaignOwnerForeignKeys()
            .Single(item => item.Table == "WorldMaterials")
            .ForeignKey;
        var links = await ReadForeignKeysAsync("WorldMaterials", cancellationToken);
        var matches = links.Where(link => link.ShapeEquals(expected)).ToArray();
        if (matches.Length > 1 || links.Any(link => !link.ShapeEquals(expected)) ||
            matches.Length == 0 && !allowMissing)
            throw Diagnostic("WorldMaterials foreign key", "The source owner relationship is missing or unexplained.");
        return matches.SingleOrDefault()?.Name;
    }

    internal Task DetachWorldMaterialsCampaignForeignKeyAsync(
        string name,
        CancellationToken cancellationToken)
    {
        return CampaignMigrationSql.ExecuteAsync(
            connection,
            $"ALTER TABLE {QuoteIdentifier("WorldMaterials")} DROP FOREIGN KEY {QuoteIdentifier(name)}",
            cancellationToken);
    }

    internal async Task ValidateNoMaterialInboundForeignKeysAsync(CancellationToken cancellationToken)
    {
        var incoming = await CampaignMigrationSql.ReadAsync(
            connection,
            """
            SELECT TABLE_NAME
            FROM information_schema.key_column_usage
            WHERE TABLE_SCHEMA = DATABASE()
              AND REFERENCED_TABLE_NAME IN ('WorldMaterials', 'WorldMaterial', 'SystemMaterial')
            LIMIT 1
            """,
            reader => reader.GetString(0),
            cancellationToken);
        if (incoming.Count != 0)
            throw Diagnostic("material foreign-key boundary", "An unexplained incoming material relationship exists.");
    }
}
