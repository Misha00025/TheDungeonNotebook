using System.Data;
using System.Data.Common;
using System.Text;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed partial class CampaignCalendarJournalStep
{
    private const string EfProductVersion = "9.0.11";
    private static readonly HashSet<string> RetainedTables = new(StringComparer.Ordinal)
    {
        "CampaignTemplates",
        "CharacterMetadata",
        "BestiaryCreatures",
        "CharacterAssignments",
        "FormulaMetadata",
        "ViewMetadata",
        "ItemDefinitions",
        "SkillDefinitions",
        "CharacterItems",
        "CharacterSkills",
        "BestiaryItemChoices",
        "BestiarySkillChoices",
        "WorldMaterials"
    };
    private static readonly HashSet<string> TargetTables = new(StringComparer.Ordinal)
    {
        "Campaign",
        "CampaignMember",
        "JournalRecord",
        "JournalParticipant"
    };
    private static readonly HashSet<string> CampaignOwnerTables = new(StringComparer.Ordinal)
    {
        "CampaignTemplates",
        "CharacterMetadata",
        "BestiaryCreatures",
        "FormulaMetadata",
        "ViewMetadata",
        "ItemDefinitions",
        "SkillDefinitions",
        "WorldMaterials"
    };
    private static readonly HashSet<string> ArchivedTables = new(StringComparer.Ordinal)
    {
        "Campaigns", "CampaignMembers", "CampaignCalendars", "JournalRecords",
        "JournalParticipants", "JournalStatuses", "CharacterCatalogEntries",
        "CatalogAdditionReceipts", "CatalogEntries"
    };

    internal async partial Task RebindAsync(string mode, CancellationToken cancellationToken)
    {
        var upgrade = RequireMode(mode);
        await ValidateOwnershipAsync(mode, resuming: true, requireFinal: false, cancellationToken);
        if (!upgrade)
            return;

        foreach (var (tableName, expected) in GetCampaignOwnerForeignKeys())
        {
            await ValidateJoinAsync(tableName, expected, cancellationToken);
            await ReplaceForeignKeyAsync(tableName, expected, cancellationToken);
        }
        foreach (var (tableName, expected) in GetMembershipForeignKeys())
        {
            await ValidateJoinAsync(tableName, expected, cancellationToken);
            await ReplaceForeignKeyAsync(tableName, expected, cancellationToken);
        }

        foreach (var tableName in new[] { "JournalParticipants", "CharacterCatalogEntries", "CatalogAdditionReceipts" })
            if (await TableExistsAsync(tableName, cancellationToken))
                await DetachLegacyCharacterForeignKeysAsync(tableName, cancellationToken);

        await ValidateOwnershipAsync(mode, resuming: true, requireFinal: true, cancellationToken);
    }

    internal async Task ValidateOwnershipAsync(
        string mode,
        bool resuming,
        bool requireFinal,
        CancellationToken cancellationToken)
    {
        var upgrade = RequireMode(mode);
        if (!upgrade)
        {
            foreach (var archived in ArchivedTables)
                if (await TableExistsAsync(archived, cancellationToken))
                    throw Diagnostic($"{archived} table", "An empty installation contains an archived table.");
            if (requireFinal)
                await ValidateSchemaAsync(mode, requireComplete: true, cancellationToken);
            return;
        }

        foreach (var (tableName, expected) in GetCampaignOwnerForeignKeys())
            await ValidateOwnerBindingAsync(tableName, expected, resuming, requireFinal, cancellationToken);
        foreach (var (tableName, expected) in GetMembershipForeignKeys())
            await ValidateOwnerBindingAsync(tableName, expected, resuming, requireFinal, cancellationToken);

        foreach (var archived in new[] { "JournalParticipants", "CharacterCatalogEntries", "CatalogAdditionReceipts" })
        {
            if (!await TableExistsAsync(archived, cancellationToken))
                continue;
            var liveCharacterLinks = (await ReadForeignKeysAsync(archived, cancellationToken))
                .Where(IsLiveCharacterForeignKey)
                .ToArray();
            if (requireFinal && liveCharacterLinks.Length != 0)
                throw Diagnostic($"{archived} foreign key", "An archived table still references live characters.");
            if (liveCharacterLinks.Length > 1)
                throw Diagnostic($"{archived} foreign key", "The archived table has duplicate live character links.");
            if (!resuming && liveCharacterLinks.Length != 1)
                throw Diagnostic($"{archived} foreign key", "The archived character relationship is detached outside a recognized retry.");
        }

        await ValidateBoundaryInventoryAsync(mode, requireFinal, cancellationToken);
    }

    internal async partial Task PrepareSchemaAsync(string mode, CancellationToken cancellationToken)
    {
        var upgrade = RequireMode(mode);
        var operations = GetUpOperations();
        await ValidateSchemaAsync(mode, requireComplete: false, cancellationToken);

        foreach (var operation in operations)
        {
            cancellationToken.ThrowIfCancellationRequested();
            switch (operation)
            {
                case CreateTableOperation createTable:
                    if (upgrade && !TargetTables.Contains(createTable.Name))
                        continue;
                    if (!await TableExistsAsync(createTable.Name, cancellationToken))
                        await ExecuteOperationAsync(createTable, cancellationToken);
                    break;

                case CreateIndexOperation createIndex:
                    if (upgrade && !TargetTables.Contains(createIndex.Table))
                        continue;
                    if (!await TableExistsAsync(createIndex.Table, cancellationToken))
                        throw Diagnostic($"{createIndex.Table} index", "The index target table is missing.");
                    if (!await HasIndexShapeAsync(createIndex.Table, IndexShape.From(createIndex), cancellationToken))
                        await ExecuteOperationAsync(createIndex, cancellationToken);
                    break;

                default:
                    throw Diagnostic("campaign baseline schema operation", "The operation type is unsupported.");
            }
        }

        await ValidateSchemaAsync(mode, requireComplete: true, cancellationToken);
    }

    internal async Task ValidateSchemaAsync(
        string mode,
        bool requireComplete,
        CancellationToken cancellationToken)
    {
        var upgrade = RequireMode(mode);
        var operations = GetUpOperations();
        var tableOperations = operations.OfType<CreateTableOperation>().ToArray();
        var indexOperations = operations.OfType<CreateIndexOperation>().ToArray();
        var defaults = await ReadSchemaDefaultsAsync(cancellationToken);

        foreach (var table in tableOperations)
        {
            var exists = await TableExistsAsync(table.Name, cancellationToken);
            if (!exists)
            {
                if (requireComplete || upgrade && RetainedTables.Contains(table.Name))
                    throw Diagnostic($"{table.Name} table", "The required table is missing.");
                continue;
            }

            var indexes = indexOperations
                .Where(index => string.Equals(index.Table, table.Name, StringComparison.Ordinal))
                .Select(IndexShape.From)
                .ToArray();
            var tableComplete = requireComplete || upgrade && RetainedTables.Contains(table.Name);
            await ValidateTableAsync(table, indexes, defaults, upgrade, tableComplete, cancellationToken);
        }
    }

    internal async Task ValidateStageThreeTableShapeAsync(
        CreateTableOperation table,
        IReadOnlyList<CreateIndexOperation> indexes,
        bool requireComplete,
        IReadOnlyList<ForeignKeyShape> foreignKeys,
        IReadOnlyList<IndexShape> allowedSupportIndexes,
        CancellationToken cancellationToken) =>
        await ValidateTableAsync(
            table,
            indexes.Select(IndexShape.From).ToArray(),
            await ReadSchemaDefaultsAsync(cancellationToken),
            false,
            requireComplete,
            cancellationToken,
            foreignKeys,
            allowedSupportIndexes);

    internal static ForeignKeyShape StageThreeForeignKey(
        string[] columns,
        string principalTable,
        string[] principalColumns,
        string name) =>
        new(columns, principalTable, principalColumns, "RESTRICT", name);

    internal static IndexShape StageThreeSupportIndex(string[] columns) =>
        new(false, columns);

    internal async Task RecordEfBaselineAsync(CancellationToken cancellationToken)
    {
        var mode = await ReadRecordedModeAsync(cancellationToken);
        await ValidateSchemaAsync(mode, requireComplete: true, cancellationToken);

        if (!await historyRepository.ExistsAsync(cancellationToken))
        {
            var createScript = historyRepository.GetCreateScript();
            await CampaignMigrationSql.ExecuteAsync(connection, createScript, cancellationToken);
        }
        await ValidateEfHistoryTableAsync(cancellationToken);

        var applied = await historyRepository.GetAppliedMigrationsAsync(cancellationToken);
        var expectedVersion = GetEfProductVersion();
        if (applied.Count > 1 ||
            applied.Count == 1 &&
            (!string.Equals(applied[0].MigrationId, EfMigrationId, StringComparison.Ordinal) ||
             !string.Equals(applied[0].ProductVersion, expectedVersion, StringComparison.Ordinal)))
            throw Diagnostic("__CampaignMigrationsHistory", "The EF baseline row differs.");
        if (applied.Count == 1)
            return;

        var insertScript = historyRepository.GetInsertScript(new HistoryRow(EfMigrationId, expectedVersion));
        await CampaignMigrationSql.ExecuteAsync(connection, insertScript, cancellationToken);
        var confirmed = await historyRepository.GetAppliedMigrationsAsync(cancellationToken);
        if (confirmed.Count != 1 ||
            !string.Equals(confirmed[0].MigrationId, EfMigrationId, StringComparison.Ordinal) ||
            !string.Equals(confirmed[0].ProductVersion, expectedVersion, StringComparison.Ordinal))
            throw Diagnostic("__CampaignMigrationsHistory", "The EF baseline row was not confirmed.");
    }

    private IReadOnlyList<MigrationOperation> GetUpOperations()
    {
        return GetTargetMigration().UpOperations;
    }

    private Migration GetTargetMigration()
    {
        if (!migrationsAssembly.Migrations.TryGetValue(EfMigrationId, out var migrationType))
            throw Diagnostic($"{EfMigrationId} migration", "The target EF baseline is not packaged.");
        return migrationsAssembly.CreateMigration(
            migrationType,
            db.Database.ProviderName ?? throw Diagnostic("campaign EF provider", "The provider is unavailable."));
    }

    private string GetEfProductVersion() =>
        GetTargetMigration().TargetModel.FindAnnotation("ProductVersion")?.Value as string ?? EfProductVersion;

    internal async Task ExecuteOperationAsync(
        MigrationOperation operation,
        CancellationToken cancellationToken)
    {
        var commands = migrationsSqlGenerator.Generate([operation]);
        foreach (var command in commands)
            await CampaignMigrationSql.ExecuteAsync(connection, command.CommandText, cancellationToken);
    }

    private async Task ValidateTableAsync(
        CreateTableOperation table,
        IReadOnlyList<IndexShape> expectedIndexes,
        SchemaDefaults defaults,
        bool upgrade,
        bool requireComplete,
        CancellationToken cancellationToken,
        IReadOnlyList<ForeignKeyShape>? expectedForeignKeysOverride = null,
        IReadOnlyList<IndexShape>? allowedSupportIndexes = null)
    {
        var columns = await ReadColumnsAsync(table.Name, cancellationToken);
        if (columns.Count != table.Columns.Count)
            throw Diagnostic($"{table.Name} columns", "The column set differs.");
        var physicalColumns = columns.ToDictionary(column => column.Name, StringComparer.Ordinal);
        foreach (var expected in table.Columns)
        {
            if (!physicalColumns.TryGetValue(expected.Name, out var actual))
                throw Diagnostic($"{table.Name}.{expected.Name}", "The column is missing.");
            var expectedIdentity = IsIdentity(expected);
            var expectedDefault = GetDefaultValue(expected);
            var expectsStringCollation = IsStringType(expected.ColumnType);
            var expectedCollation = expected.Collation ?? defaults.Collation;
            var expectedCharacterSet = expected.Collation is null
                ? defaults.CharacterSet
                : await ReadCollationCharacterSetAsync(expected.Collation, cancellationToken);
            if (!string.Equals(actual.Name, expected.Name, StringComparison.Ordinal) ||
                !string.Equals(NormalizeStoreType(actual.ColumnType), NormalizeStoreType(expected.ColumnType), StringComparison.Ordinal) ||
                actual.IsNullable != expected.IsNullable ||
                actual.IsIdentity != expectedIdentity ||
                !string.Equals(NormalizeDefault(actual.DefaultValue), NormalizeDefault(expectedDefault), StringComparison.Ordinal) ||
                expectsStringCollation &&
                (!string.Equals(actual.CharacterSet, expectedCharacterSet, StringComparison.OrdinalIgnoreCase) ||
                 !string.Equals(actual.Collation, expectedCollation, StringComparison.OrdinalIgnoreCase)))
                throw Diagnostic($"{table.Name}.{expected.Name}", "The column definition differs.");
        }

        var actualIndexes = await ReadIndexesAsync(table.Name, cancellationToken);
        var requiredKeyShapes = new List<IndexShape>();
        if (table.PrimaryKey is not null)
            requiredKeyShapes.Add(IndexShape.From(table.PrimaryKey));
        requiredKeyShapes.AddRange(table.UniqueConstraints.Select(IndexShape.From));
        var missingKey = requiredKeyShapes.FirstOrDefault(required =>
            !actualIndexes.Any(actual => actual.ShapeEquals(required)));
        if (missingKey is not null)
            throw Diagnostic(
                $"{table.Name} {(missingKey.IsPrimary ? "PRIMARY" : "UNIQUE")} ({string.Join(", ", missingKey.Columns)})",
                "The required key shape is missing.");

        var expectedAll = requiredKeyShapes.Concat(expectedIndexes).ToArray();
        if (requireComplete &&
            expectedIndexes.Any(expected => !actualIndexes.Any(actual => actual.ShapeEquals(expected))))
            throw Diagnostic($"{table.Name} index", "A target index is missing.");

        var actualForeignKeys = await ReadForeignKeysAsync(table.Name, cancellationToken);
        var expectedForeignKeys = (expectedForeignKeysOverride ?? table.ForeignKeys
                .Select(ForeignKeyShape.From).ToArray())
            .Where(foreignKey => !IsDeferredOwnerForeignKey(table.Name, foreignKey, upgrade))
            .ToArray();
        var comparedActualForeignKeys = actualForeignKeys
            .Where(foreignKey => !IsDeferredOwnerForeignKey(table.Name, foreignKey, upgrade))
            .ToArray();
        if (!SameMultiset(
                expectedForeignKeys,
                comparedActualForeignKeys,
                (left, right) => left.ShapeEquals(right)))
            throw Diagnostic($"{table.Name} foreign key", "The foreign-key set differs.");

        var fkSupportIndexes = actualForeignKeys
            .Select(foreignKey => new IndexShape(false, foreignKey.Columns))
            .ToArray();
        foreach (var actual in actualIndexes)
        {
            if (expectedAll.Any(expected => actual.ShapeEquals(expected)))
                continue;
            if (!actual.IsUnique &&
                (fkSupportIndexes.Any(support => actual.ShapeEquals(support)) ||
                 allowedSupportIndexes?.Any(support => actual.ShapeEquals(support)) == true))
                continue;
            throw Diagnostic($"{table.Name} index", "An index is unexplained.");
        }

        var expectedChecks = table.CheckConstraints.Select(CheckShape.From).ToArray();
        var actualChecks = await ReadChecksAsync(table.Name, cancellationToken);
        if (!SameMultiset(expectedChecks, actualChecks, (left, right) =>
                string.Equals(left.NormalizedSql, right.NormalizedSql, StringComparison.Ordinal)))
            throw Diagnostic($"{table.Name} CHECK constraint", "The CHECK set differs.");
    }

    private static bool IsDeferredOwnerForeignKey(
        string tableName,
        ForeignKeyShape foreignKey,
        bool upgrade)
    {
        if (!upgrade)
            return false;
        if (CampaignOwnerTables.Contains(tableName) &&
            foreignKey.Columns.SequenceEqual(new[] { "CampaignId" }, StringComparer.Ordinal) &&
            foreignKey.PrincipalColumns.SequenceEqual(new[] { "Id" }, StringComparer.Ordinal) &&
            foreignKey.DeleteRule == "RESTRICT" &&
            (foreignKey.PrincipalTable is "Campaign" or "Campaigns"))
            return true;
        return string.Equals(tableName, "CharacterAssignments", StringComparison.Ordinal) &&
               foreignKey.Columns.SequenceEqual(new[] { "CampaignId", "UserId" }, StringComparer.Ordinal) &&
               foreignKey.PrincipalColumns.SequenceEqual(new[] { "CampaignId", "UserId" }, StringComparer.Ordinal) &&
               foreignKey.DeleteRule == "RESTRICT" &&
               (foreignKey.PrincipalTable is "CampaignMember" or "CampaignMembers");
    }

    private IReadOnlyList<(string Table, ForeignKeyShape ForeignKey)> GetCampaignOwnerForeignKeys() =>
        GetUpOperations().OfType<CreateTableOperation>()
            .Where(table => CampaignOwnerTables.Contains(table.Name))
            .SelectMany(table => table.ForeignKeys
                .Where(foreignKey => foreignKey.Columns.SequenceEqual(new[] { "CampaignId" }, StringComparer.Ordinal))
                .Select(foreignKey => (table.Name, ForeignKeyShape.From(foreignKey))))
            .ToArray();

    private IReadOnlyList<(string Table, ForeignKeyShape ForeignKey)> GetMembershipForeignKeys() =>
        GetUpOperations().OfType<CreateTableOperation>()
            .Where(table => string.Equals(table.Name, "CharacterAssignments", StringComparison.Ordinal))
            .SelectMany(table => table.ForeignKeys
                .Where(foreignKey => foreignKey.Columns.SequenceEqual(new[] { "CampaignId", "UserId" }, StringComparer.Ordinal))
                .Select(foreignKey => (table.Name, ForeignKeyShape.From(foreignKey))))
            .ToArray();

    private async Task ValidateOwnerBindingAsync(
        string tableName,
        ForeignKeyShape expected,
        bool resuming,
        bool requireFinal,
        CancellationToken cancellationToken)
    {
        var foreignKeys = await ReadForeignKeysAsync(tableName, cancellationToken);
        var newLink = foreignKeys.Where(link => link.ShapeEquals(expected)).ToArray();
        var sourceOwner = SourceOwner(expected);
        var oldLink = foreignKeys.Where(link => link.ShapeEquals(sourceOwner)).ToArray();

        if (newLink.Length > 1 || oldLink.Length > 1 ||
            foreignKeys.Any(link =>
                link.Columns.SequenceEqual(expected.Columns, StringComparer.Ordinal) &&
                !link.ShapeEquals(expected) &&
                !link.ShapeEquals(sourceOwner)))
            throw Diagnostic($"{tableName} foreign key", "The ownership state is unexplained.");

        if (requireFinal)
        {
            if (newLink.Length != 1 || oldLink.Length != 0)
                throw Diagnostic($"{tableName} foreign key", "The relationship is not bound to the active owner.");
            return;
        }
        if (!resuming && (oldLink.Length != 1 || newLink.Length != 0))
            throw Diagnostic($"{tableName} foreign key", "The source relationship is missing.");
        if (resuming && oldLink.Length + newLink.Length == 0)
            throw Diagnostic($"{tableName} foreign key", "Neither source nor target relationship exists.");
    }

    private static ForeignKeyShape SourceOwner(ForeignKeyShape expected) =>
        expected with { PrincipalTable = expected.PrincipalTable == "Campaign" ? "Campaigns" : "CampaignMembers" };

    internal async Task ValidateJoinAsync(
        string tableName,
        ForeignKeyShape foreignKey,
        CancellationToken cancellationToken)
    {
        var conditions = foreignKey.Columns.Zip(foreignKey.PrincipalColumns,
            (child, parent) => $"c.{QuoteIdentifier(child)} = p.{QuoteIdentifier(parent)}");
        var nullLinkFilter = tableName is ("JournalParticipants" or "JournalParticipant") &&
                             foreignKey.Columns.Contains("CharacterId", StringComparer.Ordinal)
            ? " AND c.`CharacterId` IS NOT NULL"
            : string.Empty;
        var sql = $"SELECT COUNT(*) FROM {QuoteIdentifier(tableName)} AS c " +
                  $"LEFT JOIN {QuoteIdentifier(foreignKey.PrincipalTable)} AS p ON {string.Join(" AND ", conditions)} " +
                  $"WHERE p.{QuoteIdentifier(foreignKey.PrincipalColumns[0])} IS NULL{nullLinkFilter}";
        var missing = await CampaignMigrationSql.ScalarAsync(connection, sql, cancellationToken);
        if (Convert.ToInt64(missing, System.Globalization.CultureInfo.InvariantCulture) != 0)
            throw Diagnostic($"{tableName} foreign-key data", "A relationship has no matching owner.");
    }

    internal async Task ReplaceForeignKeyAsync(
        string tableName,
        ForeignKeyShape expected,
        CancellationToken cancellationToken,
        ForeignKeyShape? oldForeignKey = null)
    {
        var current = await ReadForeignKeysAsync(tableName, cancellationToken);
        oldForeignKey ??= SourceOwner(expected);
        var newLinkExists = current.Any(link => link.ShapeEquals(expected));
        var old = current.SingleOrDefault(link => link.ShapeEquals(oldForeignKey));
        if (old is null)
        {
            if (newLinkExists)
                return;
            throw Diagnostic($"{tableName} foreign key", "The expected source relationship is missing.");
        }

        if (!newLinkExists)
        {
            var addSql = $"ALTER TABLE {QuoteIdentifier(tableName)} ADD CONSTRAINT {QuoteIdentifier(expected.Name)} " +
                         $"FOREIGN KEY ({string.Join(", ", expected.Columns.Select(QuoteIdentifier))}) " +
                         $"REFERENCES {QuoteIdentifier(expected.PrincipalTable)} " +
                         $"({string.Join(", ", expected.PrincipalColumns.Select(QuoteIdentifier))}) ON DELETE RESTRICT";
            await CampaignMigrationSql.ExecuteAsync(connection, addSql, cancellationToken);
            if (!(await ReadForeignKeysAsync(tableName, cancellationToken)).Any(link => link.ShapeEquals(expected)))
                throw Diagnostic($"{tableName} foreign key", "The replacement relationship was not confirmed.");
        }

        await CampaignMigrationSql.ExecuteAsync(
            connection,
            $"ALTER TABLE {QuoteIdentifier(tableName)} DROP FOREIGN KEY {QuoteIdentifier(old.Name)}",
            cancellationToken);
        var remaining = await ReadForeignKeysAsync(tableName, cancellationToken);
        if (remaining.Count(link => link.ShapeEquals(expected)) != 1 ||
            remaining.Any(link => link.ShapeEquals(oldForeignKey)))
            throw Diagnostic($"{tableName} foreign key", "The replacement relationship was not confirmed after removal.");
    }

    private async Task DetachLegacyCharacterForeignKeysAsync(string tableName, CancellationToken cancellationToken)
    {
        var links = (await ReadForeignKeysAsync(tableName, cancellationToken)).Where(IsLiveCharacterForeignKey).ToArray();
        if (links.Length == 0)
            return;
        foreach (var link in links)
        {
            await ValidateJoinAsync(tableName, link with { PrincipalTable = "CharacterMetadata" }, cancellationToken);
            await CampaignMigrationSql.ExecuteAsync(
                connection,
                $"ALTER TABLE {QuoteIdentifier(tableName)} DROP FOREIGN KEY {QuoteIdentifier(link.Name)}",
                cancellationToken);
        }
    }

    private static bool IsLiveCharacterForeignKey(ForeignKeyShape foreignKey) =>
        string.Equals(foreignKey.PrincipalTable, "CharacterMetadata", StringComparison.OrdinalIgnoreCase);

    private async Task ValidateBoundaryInventoryAsync(
        string mode,
        bool requireFinal,
        CancellationToken cancellationToken)
    {
        var tables = RetainedTables.Concat(TargetTables).Concat(ArchivedTables).ToHashSet(StringComparer.Ordinal);
        var rows = await CampaignMigrationSql.ReadAsync(
            connection,
            """
            SELECT kcu.TABLE_NAME, kcu.CONSTRAINT_NAME, kcu.COLUMN_NAME,
                   kcu.REFERENCED_TABLE_NAME, kcu.REFERENCED_COLUMN_NAME,
                   rc.DELETE_RULE, kcu.ORDINAL_POSITION
            FROM information_schema.key_column_usage AS kcu
            INNER JOIN information_schema.referential_constraints AS rc
                ON rc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
               AND rc.TABLE_NAME = kcu.TABLE_NAME
               AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
            WHERE kcu.TABLE_SCHEMA = DATABASE() AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
            ORDER BY kcu.TABLE_NAME, kcu.CONSTRAINT_NAME, kcu.ORDINAL_POSITION
            """,
            reader => new BoundaryPart(reader.GetString(0), reader.GetString(1), reader.GetString(2),
                reader.GetString(3), reader.GetString(4), NormalizeDeleteRule(reader.GetString(5))),
            cancellationToken);
        foreach (var group in rows.Where(row => tables.Contains(row.Table) || tables.Contains(row.PrincipalTable))
                     .GroupBy(row => (row.Table, row.Name)))
        {
            var link = new ForeignKeyShape(
                group.Select(row => row.Column).ToArray(),
                group.First().PrincipalTable,
                group.Select(row => row.PrincipalColumn).ToArray(),
                group.First().DeleteRule,
                group.Key.Name);
            var sourceOwnerLink = CampaignOwnerTables.Contains(group.Key.Table) &&
                                  link.Columns.SequenceEqual(new[] { "CampaignId" }, StringComparer.Ordinal) &&
                                  link.PrincipalTable == "Campaigns";
            var sourceMemberLink = group.Key.Table == "CharacterAssignments" &&
                                   link.Columns.SequenceEqual(new[] { "CampaignId", "UserId" }, StringComparer.Ordinal) &&
                                   link.PrincipalTable == "CampaignMembers";
            var targetOwnerLink = GetCampaignOwnerForeignKeys().Any(item => item.Table == group.Key.Table && item.ForeignKey.ShapeEquals(link));
            var targetMemberLink = GetMembershipForeignKeys().Any(item => item.Table == group.Key.Table && item.ForeignKey.ShapeEquals(link));
            var baselineLink = GetUpOperations().OfType<CreateTableOperation>()
                .Where(table => string.Equals(table.Name, group.Key.Table, StringComparison.Ordinal))
                .SelectMany(table => table.ForeignKeys.Select(ForeignKeyShape.From))
                .Any(expected => expected.ShapeEquals(link));
            var archivedLink = IsKnownArchivedLink(group.Key.Table, link);
            var known = baselineLink || sourceOwnerLink || sourceMemberLink || targetOwnerLink || targetMemberLink || archivedLink;
            if (!known)
                throw Diagnostic($"{group.Key.Table}.{group.Key.Name}", "The boundary foreign key is unrecognized.");
        }
    }

    internal static string QuoteIdentifier(string value) => $"`{value.Replace("`", "``", StringComparison.Ordinal)}`";

    private static bool IsKnownArchivedLink(string table, ForeignKeyShape link)
    {
        var (columns, principal, principalColumns, deleteRule) = (table, link.PrincipalTable) switch
        {
            ("CampaignMembers", "Campaigns") or
            ("JournalRecords", "Campaigns") or
            ("JournalStatuses", "Campaigns") or
            ("CatalogEntries", "Campaigns") =>
                (new[] { "CampaignId" }, "Campaigns", new[] { "Id" }, "RESTRICT"),
            ("JournalRecords", "JournalStatuses") =>
                (new[] { "CampaignId", "StatusId" }, "JournalStatuses", new[] { "CampaignId", "Id" }, "RESTRICT"),
            ("CampaignCalendars", "Campaigns") =>
                (new[] { "CampaignId" }, "Campaigns", new[] { "Id" }, "CASCADE"),
            ("JournalParticipants", "JournalRecords") =>
                (new[] { "CampaignId", "RecordId" }, "JournalRecords", new[] { "CampaignId", "Id" }, "CASCADE"),
            ("JournalParticipants", "CharacterMetadata") or
            ("CharacterCatalogEntries", "CharacterMetadata") or
            ("CatalogAdditionReceipts", "CharacterMetadata") =>
                (new[] { "CampaignId", "CharacterId" }, "CharacterMetadata", new[] { "CampaignId", "Id" }, "RESTRICT"),
            ("CharacterCatalogEntries", "CatalogEntries") =>
                (new[] { "CampaignId", "CatalogEntryId" }, "CatalogEntries", new[] { "CampaignId", "Id" }, "RESTRICT"),
            _ => (Array.Empty<string>(), string.Empty, Array.Empty<string>(), string.Empty)
        };
        return columns.Length != 0 &&
               link.Columns.SequenceEqual(columns, StringComparer.Ordinal) &&
               string.Equals(link.PrincipalTable, principal, StringComparison.OrdinalIgnoreCase) &&
               link.PrincipalColumns.SequenceEqual(principalColumns, StringComparer.Ordinal) &&
               string.Equals(link.DeleteRule, deleteRule, StringComparison.Ordinal);
    }

    private async Task<bool> TableExistsAsync(string tableName, CancellationToken cancellationToken)
    {
        var value = await CampaignMigrationSql.ScalarAsync(
            connection,
            "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = @tableName",
            cancellationToken,
            new CampaignSqlParameter("@tableName", tableName, DbType.String));
        return Convert.ToInt32(value, System.Globalization.CultureInfo.InvariantCulture) == 1;
    }

    private async Task<IReadOnlyList<PhysicalColumn>> ReadColumnsAsync(
        string tableName,
        CancellationToken cancellationToken) =>
        await CampaignMigrationSql.ReadAsync(
            connection,
            """
            SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, EXTRA, COLUMN_DEFAULT,
                   CHARACTER_SET_NAME, COLLATION_NAME
            FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = @tableName
            ORDER BY ORDINAL_POSITION
            """,
            reader => new PhysicalColumn(
                reader.GetString(0),
                reader.GetString(1),
                string.Equals(reader.GetString(2), "YES", StringComparison.Ordinal),
                reader.GetString(3).Contains("auto_increment", StringComparison.OrdinalIgnoreCase),
                reader.IsDBNull(4) ? null : reader.GetString(4),
                reader.IsDBNull(5) ? null : reader.GetString(5),
                reader.IsDBNull(6) ? null : reader.GetString(6)),
            cancellationToken,
            new CampaignSqlParameter("@tableName", tableName, DbType.String));

    private async Task<IReadOnlyList<IndexShape>> ReadIndexesAsync(
        string tableName,
        CancellationToken cancellationToken)
    {
        var parts = await CampaignMigrationSql.ReadAsync(
            connection,
            """
            SELECT INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME, SUB_PART, EXPRESSION
            FROM information_schema.statistics
            WHERE table_schema = DATABASE() AND table_name = @tableName
            ORDER BY INDEX_NAME, SEQ_IN_INDEX
            """,
            reader => new IndexPart(
                reader.GetString(0),
                reader.GetInt32(1) == 0,
                reader.IsDBNull(3) ? null : reader.GetString(3),
                reader.IsDBNull(4) ? null : reader.GetInt64(4),
                reader.IsDBNull(5) ? null : reader.GetString(5)),
            cancellationToken,
            new CampaignSqlParameter("@tableName", tableName, DbType.String));

        return parts.GroupBy(part => part.Name, StringComparer.Ordinal)
            .Select(group =>
            {
                if (group.Any(part => part.Column is null || part.PrefixLength is not null || part.Expression is not null))
                    throw Diagnostic($"{tableName} index", "The index definition is unsupported.");
                var unique = group.First().IsUnique;
                if (group.Any(part => part.IsUnique != unique))
                    throw Diagnostic($"{tableName} index", "The index definition is inconsistent.");
                return new IndexShape(
                    unique,
                    group.Select(part => part.Column!).ToArray(),
                    IsPrimary: string.Equals(group.Key, "PRIMARY", StringComparison.Ordinal));
            })
            .ToArray();
    }

    private async Task<bool> HasIndexShapeAsync(
        string tableName,
        IndexShape expected,
        CancellationToken cancellationToken)
    {
        var actual = await ReadIndexesAsync(tableName, cancellationToken);
        return actual.Any(index => index.ShapeEquals(expected));
    }

    internal Task<bool> HasIndexShapeAsync(
        string tableName,
        CreateIndexOperation operation,
        CancellationToken cancellationToken) =>
        HasIndexShapeAsync(tableName, IndexShape.From(operation), cancellationToken);

    internal async Task<IReadOnlyList<ForeignKeyShape>> ReadForeignKeysAsync(
        string tableName,
        CancellationToken cancellationToken)
    {
        var parts = await CampaignMigrationSql.ReadAsync(
            connection,
            """
            SELECT kcu.CONSTRAINT_NAME, kcu.COLUMN_NAME, kcu.REFERENCED_TABLE_NAME,
                   kcu.REFERENCED_COLUMN_NAME, kcu.ORDINAL_POSITION, rc.DELETE_RULE
            FROM information_schema.key_column_usage AS kcu
            INNER JOIN information_schema.referential_constraints AS rc
                ON rc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
               AND rc.TABLE_NAME = kcu.TABLE_NAME
               AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
            WHERE kcu.TABLE_SCHEMA = DATABASE()
              AND kcu.TABLE_NAME = @tableName
              AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
            ORDER BY kcu.CONSTRAINT_NAME, kcu.ORDINAL_POSITION
            """,
            reader => new ForeignKeyPart(
                reader.GetString(0),
                reader.GetString(1),
                reader.GetString(2),
                reader.GetString(3),
                NormalizeDeleteRule(reader.GetString(5))),
            cancellationToken,
            new CampaignSqlParameter("@tableName", tableName, DbType.String));

        return parts.GroupBy(part => part.Name, StringComparer.Ordinal)
            .Select(group => new ForeignKeyShape(
                group.Select(part => part.Column).ToArray(),
                group.First().PrincipalTable,
                group.Select(part => part.PrincipalColumn).ToArray(),
                group.First().DeleteRule,
                group.Key))
            .ToArray();
    }

    private async Task<IReadOnlyList<CheckShape>> ReadChecksAsync(
        string tableName,
        CancellationToken cancellationToken) =>
        await CampaignMigrationSql.ReadAsync(
            connection,
            """
            SELECT cc.CHECK_CLAUSE, tc.ENFORCED
            FROM information_schema.table_constraints AS tc
            INNER JOIN information_schema.check_constraints AS cc
                ON cc.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA
               AND cc.CONSTRAINT_NAME = tc.CONSTRAINT_NAME
            WHERE tc.TABLE_SCHEMA = DATABASE()
              AND tc.TABLE_NAME = @tableName
              AND tc.CONSTRAINT_TYPE = 'CHECK'
            ORDER BY tc.CONSTRAINT_NAME
            """,
            reader =>
            {
                if (!string.Equals(reader.GetString(1), "YES", StringComparison.OrdinalIgnoreCase))
                    throw Diagnostic($"{tableName} CHECK constraint", "The CHECK is not enforced.");
                return new CheckShape(NormalizeCheckExpression(reader.GetString(0)));
            },
            cancellationToken,
            new CampaignSqlParameter("@tableName", tableName, DbType.String));

    private async Task<SchemaDefaults> ReadSchemaDefaultsAsync(CancellationToken cancellationToken)
    {
        var rows = await CampaignMigrationSql.ReadAsync(
            connection,
            """
            SELECT DEFAULT_CHARACTER_SET_NAME, DEFAULT_COLLATION_NAME
            FROM information_schema.schemata
            WHERE schema_name = DATABASE()
            """,
            reader => new SchemaDefaults(reader.GetString(0), reader.GetString(1)),
            cancellationToken);
        return rows.Count == 1
            ? rows[0]
            : throw Diagnostic("campaign database character defaults", "The character defaults are unavailable.");
    }

    private async Task<string> ReadCollationCharacterSetAsync(
        string collation,
        CancellationToken cancellationToken)
    {
        var rows = await CampaignMigrationSql.ReadAsync(
            connection,
            "SELECT CHARACTER_SET_NAME FROM information_schema.collations WHERE COLLATION_NAME = @collation",
            reader => reader.GetString(0),
            cancellationToken,
            new CampaignSqlParameter("@collation", collation, DbType.String));
        return rows.Count == 1
            ? rows[0]
            : throw Diagnostic($"column collation {collation}", "The collation is unavailable.");
    }

    private async Task ValidateEfHistoryTableAsync(CancellationToken cancellationToken)
    {
        var columns = await CampaignMigrationSql.ReadAsync(
            connection,
            """
            SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, IS_NULLABLE, COLUMN_KEY
            FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = '__CampaignMigrationsHistory'
            ORDER BY ORDINAL_POSITION
            """,
            reader => new HistoryColumn(
                reader.GetString(0),
                reader.GetString(1),
                reader.IsDBNull(2) ? null : reader.GetInt64(2),
                reader.GetString(3),
                reader.GetString(4)),
            cancellationToken);
        if (columns.Count != 2 ||
            columns[0] != new HistoryColumn("MigrationId", "varchar", 150, "NO", "PRI") ||
            columns[1] != new HistoryColumn("ProductVersion", "varchar", 32, "NO", ""))
            throw Diagnostic("__CampaignMigrationsHistory columns", "The table shape differs.");

        var indexNames = await CampaignMigrationSql.ReadAsync(
            connection,
            """
            SELECT DISTINCT INDEX_NAME
            FROM information_schema.statistics
            WHERE table_schema = DATABASE() AND table_name = '__CampaignMigrationsHistory'
            ORDER BY INDEX_NAME
            """,
            reader => reader.GetString(0),
            cancellationToken);
        if (!indexNames.SequenceEqual(new[] { "PRIMARY" }, StringComparer.Ordinal))
            throw Diagnostic("__CampaignMigrationsHistory index", "The index set differs.");
    }

    private async Task<string> ReadRecordedModeAsync(CancellationToken cancellationToken)
    {
        var rows = await CampaignMigrationSql.ReadAsync(
            connection,
            "SELECT `SourceKind` FROM `DataMigration` WHERE `Id` = @id",
            reader => reader.GetString(0),
            cancellationToken,
            new CampaignSqlParameter("@id", Id, DbType.String));
        return rows.Count == 1 && (rows[0] is "empty" or "upgrade")
            ? rows[0]
            : throw Diagnostic("DataMigration.SourceKind", "The recorded mode is missing or invalid.");
    }

    private static bool RequireMode(string mode) =>
        mode switch
        {
            "empty" => false,
            "upgrade" => true,
            _ => throw Diagnostic("DataMigration.SourceKind", "The migration mode is unsupported.")
        };

    private static bool IsIdentity(ColumnOperation column) =>
        string.Equals(
            column.FindAnnotation("MySql:ValueGenerationStrategy")?.Value?.ToString(),
            "IdentityColumn",
            StringComparison.Ordinal);

    private static string? GetDefaultValue(ColumnOperation column)
    {
        if (column.DefaultValueSql is not null)
            return column.DefaultValueSql;
        return column.DefaultValue switch
        {
            null => null,
            bool value => value ? "1" : "0",
            string value => value,
            IFormattable value => value.ToString(null, System.Globalization.CultureInfo.InvariantCulture),
            _ => column.DefaultValue.ToString()
        };
    }

    private static string NormalizeStoreType(string? type) =>
        string.Concat((type ?? string.Empty).Where(character => !char.IsWhiteSpace(character)))
            .ToLowerInvariant();

    private static bool IsStringType(string? type)
    {
        var normalized = NormalizeStoreType(type);
        return normalized.StartsWith("char(", StringComparison.Ordinal) ||
               normalized.StartsWith("varchar(", StringComparison.Ordinal) ||
               normalized.Contains("text", StringComparison.Ordinal);
    }

    private static string NormalizeDefault(string? value)
    {
        if (value is null)
            return string.Empty;
        var normalized = value.Trim();
        if (normalized.Length >= 2 && normalized[0] == '\'' && normalized[^1] == '\'')
            normalized = normalized[1..^1].Replace("''", "'", StringComparison.Ordinal);
        return string.Equals(normalized, "NULL", StringComparison.OrdinalIgnoreCase)
            ? string.Empty
            : normalized.ToLowerInvariant();
    }

    private static string NormalizeDeleteRule(string value) =>
        value.Replace(" ", string.Empty, StringComparison.Ordinal).ToUpperInvariant() is "NOACTION" or "RESTRICT"
            ? "RESTRICT"
            : value.ToUpperInvariant();

    private static string NormalizeSqlExpression(string expression)
    {
        var builder = new StringBuilder(expression.Length);
        var inString = false;
        for (var index = 0; index < expression.Length; index++)
        {
            var character = expression[index];
            if (character == '\'' && (index == 0 || expression[index - 1] != '\\'))
            {
                inString = !inString;
                builder.Append(character);
                continue;
            }
            if (character == '`')
                continue;
            if (char.IsWhiteSpace(character) && !inString)
                continue;
            builder.Append(inString ? character : char.ToLowerInvariant(character));
        }
        var text = builder.ToString();
        while (IsWrapped(text))
            text = text[1..^1];
        return text;
    }

    private static string NormalizeCheckExpression(string expression)
    {
        var normalized = NormalizeSqlExpression(
            expression
                .Replace("_utf8mb4\\'\\'", "_utf8mb4''", StringComparison.Ordinal)
                .Replace("_utf8mb4\\\\'\\\\'", "_utf8mb4''", StringComparison.Ordinal));

        const string deadlineFrozen =
            "((DeadlineYear IS NULL AND DeadlineMonth IS NULL AND DeadlineDay IS NULL) OR " +
            "(DeadlineYear IS NOT NULL AND DeadlineMonth IS NOT NULL AND DeadlineDay IS NOT NULL)) AND " +
            "NOT (DeadlineYear IS NOT NULL AND HistoricalDeadline IS NOT NULL)";
        const string deadlineMySql8 =
            "((((`DeadlineYear` is null) and (`DeadlineMonth` is null) and (`DeadlineDay` is null)) or " +
            "((`DeadlineYear` is not null) and (`DeadlineMonth` is not null) and (`DeadlineDay` is not null))) and " +
            "((`DeadlineYear` is null) or (`HistoricalDeadline` is null)))";
        const string participantFrozen =
            "(CharacterId IS NULL AND Name IS NOT NULL AND Name <> '') OR " +
            "(CharacterId IS NOT NULL AND Name IS NULL)";
        const string participantMySql8 =
            "(((`CharacterId` is null) and (`Name` is not null) and (`Name` <> _utf8mb4'')) or " +
            "((`CharacterId` is not null) and (`Name` is null)))";

        var deadline = NormalizeSqlExpression(deadlineFrozen);
        if (string.Equals(normalized, deadline, StringComparison.Ordinal) ||
            string.Equals(normalized, NormalizeSqlExpression(deadlineMySql8), StringComparison.Ordinal))
            return deadline;

        var participant = NormalizeSqlExpression(participantFrozen);
        if (string.Equals(normalized, participant, StringComparison.Ordinal) ||
            string.Equals(normalized, NormalizeSqlExpression(participantMySql8), StringComparison.Ordinal))
            return participant;

        return normalized;
    }

    private static bool IsWrapped(string expression)
    {
        if (expression.Length < 2 || expression[0] != '(' || expression[^1] != ')')
            return false;
        var depth = 0;
        var inString = false;
        for (var index = 0; index < expression.Length; index++)
        {
            var character = expression[index];
            if (character == '\'' && (index == 0 || expression[index - 1] != '\\'))
                inString = !inString;
            if (inString)
                continue;
            if (character == '(')
                depth++;
            else if (character == ')' && --depth == 0 && index < expression.Length - 1)
                return false;
        }
        return depth == 0 && !inString;
    }

    private static bool SameMultiset<T>(
        IReadOnlyList<T> expected,
        IReadOnlyList<T> actual,
        Func<T, T, bool> matches)
    {
        if (expected.Count != actual.Count)
            return false;
        var remaining = actual.ToList();
        foreach (var item in expected)
        {
            var index = remaining.FindIndex(candidate => matches(item, candidate));
            if (index < 0)
                return false;
            remaining.RemoveAt(index);
        }
        return remaining.Count == 0;
    }

    private sealed record PhysicalColumn(
        string Name,
        string ColumnType,
        bool IsNullable,
        bool IsIdentity,
        string? DefaultValue,
        string? CharacterSet,
        string? Collation);

    private sealed record IndexPart(
        string Name,
        bool IsUnique,
        string? Column,
        long? PrefixLength,
        string? Expression);

    internal sealed record IndexShape(
        bool IsUnique,
        IReadOnlyList<string> Columns,
        bool IsPrimary = false)
    {
        public bool ShapeEquals(IndexShape other) =>
            IsUnique == other.IsUnique &&
            IsPrimary == other.IsPrimary &&
            Columns.SequenceEqual(other.Columns, StringComparer.Ordinal);

        public static IndexShape From(CreateIndexOperation operation) =>
            new(operation.IsUnique, operation.Columns);

        public static IndexShape From(AddPrimaryKeyOperation operation) =>
            new(true, operation.Columns, IsPrimary: true);

        public static IndexShape From(AddUniqueConstraintOperation operation) =>
            new(true, operation.Columns);
    }

    private sealed record ForeignKeyPart(
        string Name,
        string Column,
        string PrincipalTable,
        string PrincipalColumn,
        string DeleteRule);

    internal sealed record ForeignKeyShape(
        IReadOnlyList<string> Columns,
        string PrincipalTable,
        IReadOnlyList<string> PrincipalColumns,
        string DeleteRule,
        string Name)
    {
        public bool ShapeEquals(ForeignKeyShape other) =>
            Columns.SequenceEqual(other.Columns, StringComparer.Ordinal) &&
            string.Equals(PrincipalTable, other.PrincipalTable, StringComparison.OrdinalIgnoreCase) &&
            PrincipalColumns.SequenceEqual(other.PrincipalColumns, StringComparer.Ordinal) &&
            string.Equals(DeleteRule, other.DeleteRule, StringComparison.Ordinal);

        public static ForeignKeyShape From(AddForeignKeyOperation operation) =>
            new(
                operation.Columns,
                operation.PrincipalTable,
                operation.PrincipalColumns ?? throw Diagnostic($"{operation.Name} foreign key", "Principal columns are missing."),
                NormalizeDeleteRule(operation.OnDelete.ToString()),
                operation.Name);
    }

    private sealed record BoundaryPart(
        string Table,
        string Name,
        string Column,
        string PrincipalTable,
        string PrincipalColumn,
        string DeleteRule);

    private sealed record CheckShape(string NormalizedSql)
    {
        public static CheckShape From(AddCheckConstraintOperation operation) =>
            new(NormalizeCheckExpression(operation.Sql));
    }

    private sealed record SchemaDefaults(string CharacterSet, string Collation);

    private sealed record HistoryColumn(string Name, string Type, long? Length, string Nullable, string Key);
}
