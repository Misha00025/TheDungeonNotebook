using System.Data;
using System.Text.Json;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Tdn.Campaigns.Materials;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed partial class WorldSystemMaterialsStep
{
    internal async partial Task PrepareSchemaAsync(string mode, CancellationToken cancellationToken)
    {
        RequireUpgrade(mode);
        var migration = GetTargetMigration();
        var tables = migration.UpOperations.OfType<CreateTableOperation>().ToArray();
        var indexes = migration.UpOperations.OfType<CreateIndexOperation>().ToArray();
        foreach (var table in tables)
        {
            if (table.Name is not ("WorldMaterial" or "SystemMaterial"))
                throw Diagnostic("002 schema operation", "The material schema contains an unsupported table.");
            if (await TableExistsAsync(table.Name, cancellationToken))
            {
                await schema.ValidateMaterialTargetTableShapeAsync(
                    table,
                    indexes.Where(index => index.Table == table.Name).ToArray(),
                    requireComplete: false,
                    cancellationToken);
                continue;
            }
            await ExecuteOperationAsync(table, cancellationToken);
        }
        foreach (var index in indexes)
        {
            if (index.Table is not ("WorldMaterial" or "SystemMaterial"))
                throw Diagnostic("002 schema operation", "The material schema contains an unsupported index.");
            if (await schema.HasMaterialIndexShapeAsync(index.Table, index, cancellationToken))
                continue;
            await ExecuteOperationAsync(index, cancellationToken);
        }
        foreach (var table in tables)
            await schema.ValidateMaterialTargetTableShapeAsync(
                table,
                indexes.Where(index => index.Table == table.Name).ToArray(),
                requireComplete: true,
                cancellationToken);
    }

    internal async partial Task CopyAsync(string mode, CancellationToken cancellationToken)
    {
        RequireUpgrade(mode);
        await ReadAndValidateSourceAsync(cancellationToken);
        var existingIds = await ValidateRowsAsync(requireComplete: false, cancellationToken);
        foreach (var item in source.Values)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (existingIds.Contains(item.Id))
                continue;
            var table = item.Table;
            await CampaignMigrationSql.ExecuteAsync(
                Connection,
                $"""
                INSERT INTO {QuoteIdentifier(table)}
                    (`Id`, `CampaignId`, `Title`, `Description`, `TypeKey`, `Tags`, `IsPublic`)
                VALUES (@id, @campaignId, @title, @description, @typeKey, @tags, @isPublic)
                """,
                cancellationToken,
                new CampaignSqlParameter("@id", item.Id, DbType.Guid),
                new CampaignSqlParameter("@campaignId", item.CampaignId, DbType.Int32),
                new CampaignSqlParameter("@title", item.Title, DbType.String),
                new CampaignSqlParameter("@description", item.Description, DbType.String),
                new CampaignSqlParameter("@typeKey", item.TypeKey, DbType.String),
                new CampaignSqlParameter("@tags", JsonSerializer.Serialize(item.Tags), DbType.String),
                new CampaignSqlParameter("@isPublic", item.IsPublic, DbType.Boolean));
            existingIds.Add(item.Id);
        }
        await CopyFilesAsync(cancellationToken);
        _ = await ValidateRowsAsync(requireComplete: true, cancellationToken);
    }

    private async Task<HashSet<Guid>> ValidateRowsAsync(bool requireComplete, CancellationToken cancellationToken)
    {
        var found = new HashSet<Guid>();
        foreach (var table in new[] { "WorldMaterial", "SystemMaterial" })
        {
            if (!await TableExistsAsync(table, cancellationToken))
            {
                if (requireComplete)
                    throw Diagnostic($"{table} table", "The material target table is missing.");
                continue;
            }
            await using var command = Connection.CreateCommand();
            command.CommandText =
                $"SELECT `Id`, `CampaignId`, `Title`, `Description`, `TypeKey`, `Tags`, `IsPublic` FROM {QuoteIdentifier(table)}";
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                var id = reader.GetGuid(0);
                if (!source.TryGetValue(id, out var item) || item.Table != table || !found.Add(id))
                    throw Diagnostic($"{table} materialId={FormatGuid(id)}", "The target contains an extra or cross-collection row.");
                var row = ReadMaterialRow(reader);
                RequireTargetMatch(item, row);
            }
            if (requireComplete)
            {
                foreach (var item in source.Values.Where(item => item.Table == table))
                    if (!found.Contains(item.Id))
                        throw Diagnostic($"{table} materialId={FormatGuid(item.Id)}", "A source material is missing from the target.");
            }
        }
        foreach (var table in new[] { "WorldMaterial", "SystemMaterial" })
        {
            if (!await TableExistsAsync(table, cancellationToken))
                continue;
            var unexpected = await CampaignMigrationSql.ReadAsync(
                Connection,
                $"SELECT `Id` FROM {QuoteIdentifier(table)} WHERE `CampaignId` NOT IN (SELECT `Id` FROM `Campaign`) LIMIT 1",
                reader => reader.GetGuid(0),
                cancellationToken);
            if (unexpected.Count != 0)
                throw Diagnostic($"{table} materialId={FormatGuid(unexpected[0])}", "A target campaign owner is unavailable.");
        }
        return found;
    }

    private static TargetRow ReadMaterialRow(System.Data.Common.DbDataReader reader)
    {
        var id = reader.GetGuid(0);
        var campaignId = reader.GetInt32(1);
        var title = reader.GetString(2);
        var description = reader.GetString(3);
        var typeKey = reader.IsDBNull(4) ? null : reader.GetString(4);
        string[] tags;
        try
        {
            tags = JsonSerializer.Deserialize<string[]>(reader.GetString(5)) ?? throw new JsonException();
        }
        catch (JsonException)
        {
            throw Diagnostic($"materialId={FormatGuid(id)}", "The target tags are not a string array.");
        }
        return new TargetRow(id, campaignId, title, description, typeKey, tags, reader.GetBoolean(6));
    }

    private static void RequireTargetMatch(SourceMaterial expected, TargetRow actual)
    {
        if (actual.Id != expected.Id || actual.CampaignId != expected.CampaignId ||
            !string.Equals(actual.Title, expected.Title, StringComparison.Ordinal) ||
            !string.Equals(actual.Description, expected.Description, StringComparison.Ordinal) ||
            !string.Equals(actual.TypeKey, expected.TypeKey, StringComparison.Ordinal) ||
            !actual.Tags.SequenceEqual(expected.Tags, StringComparer.Ordinal) ||
            actual.IsPublic != expected.IsPublic)
            throw Diagnostic($"materialId={FormatGuid(expected.Id)}", "The target Metadata differs from its source.");
    }

    internal async partial Task RebindAsync(string mode, CancellationToken cancellationToken)
    {
        RequireUpgrade(mode);
        await ReadAndValidateSourceAsync(cancellationToken);
        _ = await ValidateRowsAsync(requireComplete: true, cancellationToken);
        await ValidateFilesAsync(requireComplete: true, cancellationToken);
        var sourceForeignKeyName = await schema.GetWorldMaterialsCampaignForeignKeyNameAsync(
            allowMissing: resuming,
            cancellationToken);
        if (sourceForeignKeyName is not null)
            await schema.DetachWorldMaterialsCampaignForeignKeyAsync(sourceForeignKeyName, cancellationToken);
        await schema.ValidateNoMaterialInboundForeignKeysAsync(cancellationToken);
    }

    internal async partial Task RecordEfBaselineAsync(CancellationToken cancellationToken)
    {
        await ValidateMaterialSchemaCompleteAsync(cancellationToken);
        var history = db.GetService<IHistoryRepository>();
        var migration = GetTargetMigration();
        var expectedVersion = migration.TargetModel.FindAnnotation("ProductVersion")?.Value as string ?? "9.0.11";
        if (!await history.ExistsAsync(cancellationToken))
            throw Diagnostic("__CampaignMigrationsHistory", "The EF history table disappeared during migration.");
        var applied = await history.GetAppliedMigrationsAsync(cancellationToken);
        var existing = applied.SingleOrDefault(row => row.MigrationId == EfMigrationId);
        if (existing is not null)
        {
            if (existing.ProductVersion != expectedVersion)
                throw Diagnostic("__CampaignMigrationsHistory", "The material EF product version differs.");
            return;
        }
        if (!applied.Select(row => row.MigrationId).SequenceEqual(
                new[] { CampaignCalendarJournalStep.EfMigrationId }, StringComparer.Ordinal))
            throw Diagnostic("__CampaignMigrationsHistory", "The material EF predecessor is unavailable.");
        try
        {
            await CampaignMigrationSql.ExecuteAsync(
                Connection,
                history.GetInsertScript(new HistoryRow(EfMigrationId, expectedVersion)),
                cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException && Connection.State == ConnectionState.Open)
        {
            var confirmed = await history.GetAppliedMigrationsAsync(CancellationToken.None);
            var match = confirmed.SingleOrDefault(row => row.MigrationId == EfMigrationId);
            if (match?.ProductVersion != expectedVersion)
                throw Diagnostic("__CampaignMigrationsHistory", "The material EF recording outcome is unknown.");
        }
        var result = await history.GetAppliedMigrationsAsync(cancellationToken);
        if (!result.Select(row => row.MigrationId).SequenceEqual(
                new[] { CampaignCalendarJournalStep.EfMigrationId, EfMigrationId }, StringComparer.Ordinal) ||
            result[^1].ProductVersion != expectedVersion)
            throw Diagnostic("__CampaignMigrationsHistory", "The material EF history was not confirmed.");
    }

    internal async partial Task VerifyAsync(string mode, CancellationToken cancellationToken)
    {
        RequireUpgrade(mode);
        await schema.ValidateWorldMaterialsTableShapeAsync(cancellationToken);
        await ValidateMaterialSchemaCompleteAsync(cancellationToken);
        var sourceForeignKeyName = await schema.GetWorldMaterialsCampaignForeignKeyNameAsync(
            allowMissing: true,
            cancellationToken);
        if (sourceForeignKeyName is not null)
            throw Diagnostic("WorldMaterials foreign key", "The source relationship remains attached after rebind.");
        await schema.ValidateNoMaterialInboundForeignKeysAsync(cancellationToken);
        await ReadAndValidateSourceAsync(cancellationToken);
        _ = await ValidateRowsAsync(requireComplete: true, cancellationToken);
        await ValidateFilesAsync(requireComplete: true, cancellationToken);
        await ValidateSettingsCollectionsEmptyAsync(cancellationToken);
        ValidateDefaultTypeResolution();
    }

    private async Task ValidateMaterialSchemaCompleteAsync(CancellationToken cancellationToken)
    {
        var migration = GetTargetMigration();
        var indexes = migration.UpOperations.OfType<CreateIndexOperation>().ToArray();
        foreach (var table in migration.UpOperations.OfType<CreateTableOperation>())
            await schema.ValidateMaterialTargetTableShapeAsync(
                table,
                indexes.Where(index => index.Table == table.Name).ToArray(),
                requireComplete: true,
                cancellationToken);
    }

    private void ValidateDefaultTypeResolution()
    {
        foreach (var item in source.Values)
        {
            var area = item.Scope == "world" ? MaterialArea.World : MaterialArea.System;
            if (!MaterialSettings.Defaults(area).Types.Any(type =>
                    string.Equals(type.Key, item.TypeKey, StringComparison.Ordinal)))
                throw Diagnostic($"materialId={FormatGuid(item.Id)}", "The frozen type key is not available in effective defaults.");
        }
    }

    private Migration GetTargetMigration()
    {
        var assembly = db.GetService<IMigrationsAssembly>();
        if (!assembly.Migrations.TryGetValue(EfMigrationId, out var type))
            throw Diagnostic(EfMigrationId, "The material EF migration is not packaged.");
        return assembly.CreateMigration(type, db.Database.ProviderName
            ?? throw Diagnostic("campaign EF provider", "The provider is unavailable."));
    }

    private async Task ExecuteOperationAsync(MigrationOperation operation, CancellationToken cancellationToken)
    {
        foreach (var command in db.GetService<IMigrationsSqlGenerator>().Generate([operation]))
            await CampaignMigrationSql.ExecuteAsync(Connection, command.CommandText, cancellationToken);
    }

    private static void RequireUpgrade(string mode)
    {
        if (mode != "upgrade")
            throw Diagnostic("DataMigration.SourceKind", "The material migration requires the Stage 1 upgrade source.");
    }

    private sealed record TargetRow(
        Guid Id,
        int CampaignId,
        string Title,
        string Description,
        string? TypeKey,
        string[] Tags,
        bool IsPublic);
}
