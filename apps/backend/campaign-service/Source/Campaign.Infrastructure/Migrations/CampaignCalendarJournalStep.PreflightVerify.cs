using System.Data;
using System.Data.Common;
using System.Security.Cryptography;
using System.Text;
using MongoDB.Bson;
using MongoDB.Driver;
using Tdn.Campaigns.Journal;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed partial class CampaignCalendarJournalStep
{
    private static readonly string[] SourceMigrationIds =
    [
        "20261117000100_InitialCampaigns",
        "20261117000300_TemplatesCharacters",
        "20261117000400_Formulas",
        "20261117000500_Views",
        "20261118000100_CampaignTemplate",
        "20261121000100_Catalog",
        "20261121000200_CharacterCatalog",
        "20261123000100_SeparateCatalogs",
        "20261126000100_WorldMaterials",
        "20261202000100_WorldMaterialScopes",
        "20261203000100_RemoveCatalogAdditionReceipts",
        "20261217000100_CampaignBestiary",
        "20261218000100_CampaignCalendars",
        "20261218000200_CampaignJournal",
        "20261218000300_JournalStatuses",
        "20261218000400_JournalDeadlines"
    ];

    private static readonly string[] SourceTables =
    [
        "Campaigns", "CampaignMembers", "CampaignCalendars", "JournalRecords",
        "JournalParticipants", "JournalStatuses", "CampaignTemplates",
        "CharacterMetadata", "CharacterAssignments", "BestiaryCreatures",
        "FormulaMetadata", "ViewMetadata", "ItemDefinitions", "SkillDefinitions",
        "CharacterItems", "CharacterSkills", "BestiaryItemChoices", "BestiarySkillChoices",
        "WorldMaterials", "CatalogEntries", "CharacterCatalogEntries",
        "CatalogAdditionReceipts"
    ];

    private static readonly string[] TargetTablesForPreflight =
        ["Campaign", "CampaignMember", "JournalRecord", "JournalParticipant"];

    private readonly Dictionary<string, string> preflightFiles = new(StringComparer.Ordinal);
    private readonly Dictionary<string, (long Count, string Digest)> preflightSql = new(StringComparer.Ordinal);
    private readonly Dictionary<string, (long Count, string Digest)> preflightMongo = new(StringComparer.Ordinal);
    private bool allowMissingWorldContentRoot;
    private bool preflightRootExists;

    internal async partial Task<string> PreflightAsync(
        string? recordedMode,
        CancellationToken cancellationToken)
    {
        var sourceTables = new HashSet<string>(StringComparer.Ordinal);
        foreach (var table in SourceTables)
            if (await TableExistsAsync(table, cancellationToken))
                sourceTables.Add(table);

        var targetTables = new HashSet<string>(StringComparer.Ordinal);
        foreach (var table in TargetTablesForPreflight)
            if (await TableExistsAsync(table, cancellationToken))
                targetTables.Add(table);

        var sourceHistoryExists = await TableExistsAsync("__EFMigrationsHistory", cancellationToken);
        var targetHistoryExists = await TableExistsAsync("__CampaignMigrationsHistory", cancellationToken);
        var dataHistoryExists = await TableExistsAsync("DataMigration", cancellationToken);
        var targetHistoryIds = targetHistoryExists
            ? await ReadTargetHistoryIdsAsync(cancellationToken)
            : Array.Empty<string>();

        string mode;
        var resuming = recordedMode is not null;
        if (resuming)
        {
            mode = recordedMode!;
            if (mode is not ("empty" or "upgrade"))
                throw Diagnostic("recorded migration mode", "The started campaign migration mode is unsupported.");
        }
        else
        {
            if (targetTables.Count != 0 || targetHistoryExists || targetHistoryIds.Length != 0)
                throw Diagnostic("target campaign namespace", "Target campaign data exists without migration ownership.");
            await RequireEmptyTargetMongoAsync(cancellationToken);

            var sourceFound = sourceTables.Count != 0 || sourceHistoryExists;
            if (!sourceFound)
            {
                if (dataHistoryExists)
                    await RequireEmptyControlTableAsync(cancellationToken);
                mode = "empty";
            }
            else
            {
                mode = "upgrade";
                if (!sourceTables.Contains("Campaigns") || !sourceTables.Contains("CampaignMembers") ||
                    !sourceTables.Contains("CampaignTemplates") || !sourceTables.Contains("JournalRecords") ||
                    !sourceTables.Contains("JournalParticipants") || !sourceTables.Contains("CampaignCalendars"))
                    throw Diagnostic("source campaign tables", "The supported campaign source schema is incomplete.");
                if (!sourceHistoryExists)
                    throw Diagnostic("__EFMigrationsHistory", "The supported source migration history is missing.");
                var ids = await ReadSourceHistoryIdsAsync(cancellationToken);
                if (!ids.SequenceEqual(SourceMigrationIds, StringComparer.Ordinal))
                    throw Diagnostic("__EFMigrationsHistory", "The source migration history is unknown or incomplete.");
            }
        }

        if (mode == "empty")
        {
            var legacyTables = new HashSet<string>(StringComparer.Ordinal)
            {
                "Campaigns", "CampaignMembers", "CampaignCalendars", "JournalRecords",
                "JournalParticipants", "JournalStatuses", "CatalogEntries",
                "CharacterCatalogEntries", "CatalogAdditionReceipts"
            };
            if (sourceHistoryExists || sourceTables.Any(legacyTables.Contains))
                throw Diagnostic("legacy campaign namespace", "An empty migration path contains legacy campaign data.");
        }
        else
        {
            if (!sourceTables.Contains("Campaigns"))
                throw Diagnostic("Campaigns", "The recorded upgrade source is unavailable.");
            await ValidateSourceDataAsync(cancellationToken);
            await ValidateSourceSchemaAsync(sourceTables, resuming, cancellationToken);
            await ValidateDetachedRetryAsync(targetTables, resuming, cancellationToken);
        }

        allowMissingWorldContentRoot = mode == "empty";
        if (mode == "empty")
            await ValidateEmptyNamespacesAsync(cancellationToken);
        await ValidateSchemaAsync(mode, requireComplete: targetHistoryExists, cancellationToken);
        await ValidateOwnershipAsync(mode, resuming, requireFinal: targetHistoryExists, cancellationToken);
        await ValidateCopyAsync(mode, requireComplete: targetHistoryExists, cancellationToken);
        await CaptureSourceSqlAsync(sourceTables, cancellationToken);
        preflightRootExists = await CaptureFilesAsync(cancellationToken);
        await CaptureMongoAsync(cancellationToken);
        return mode;
    }

    internal async partial Task VerifyAsync(string mode, CancellationToken cancellationToken)
    {
        await ValidateSchemaAsync(mode, requireComplete: true, cancellationToken);
        await ValidateOwnershipAsync(mode, resuming: true, requireFinal: true, cancellationToken);
        await ValidateCopyAsync(mode, requireComplete: true, cancellationToken);
        await ValidateSourceSqlAsync(cancellationToken);
        await ValidateMongoAsync(cancellationToken);
        if (RequireMode(mode))
        {
            var expected = sourceNextCampaignId ?? throw Diagnostic("Campaigns.AUTO_INCREMENT", "The source campaign allocator was not captured.");
            var actual = await ReadAutoIncrementAsync("Campaign", cancellationToken);
            if (actual < expected)
                throw Diagnostic("Campaign.AUTO_INCREMENT", "The target campaign allocator is below its source high-water mark.");
        }
        await ValidateFilesAsync(cancellationToken);
    }

    private async Task ValidateEmptyNamespacesAsync(CancellationToken cancellationToken)
    {
        await RequireEmptyCollectionAsync(CampaignMongoFormatV1.CalendarCollectionName, cancellationToken);
        await RequireEmptyCollectionAsync(CampaignMongoFormatV1.JournalCollectionName, cancellationToken);
        await RequireEmptyCollectionAsync(CampaignMongoFormatV1.SettingsCollectionName, cancellationToken);
        foreach (var collection in RetainedCollectionsV1)
            await RequireEmptyCollectionAsync(collection, cancellationToken);
        var rootExists = await CaptureFilesAsync(cancellationToken);
        if (preflightFiles.Count != 0)
            throw Diagnostic("WorldContent:RootPath", "An empty campaign installation contains files.");
        preflightRootExists = rootExists;
    }

    private async Task RequireEmptyTargetMongoAsync(CancellationToken cancellationToken)
    {
        await RequireEmptyCollectionAsync(CampaignMongoFormatV1.CalendarCollectionName, cancellationToken);
        await RequireEmptyCollectionAsync(CampaignMongoFormatV1.JournalCollectionName, cancellationToken);
        await RequireEmptyCollectionAsync(CampaignMongoFormatV1.SettingsCollectionName, cancellationToken);
    }

    private async Task ValidateSourceSchemaAsync(
        IReadOnlySet<string> existingTables,
        bool resuming,
        CancellationToken cancellationToken)
    {
        var required = new[]
        {
            "Campaigns", "CampaignMembers", "CampaignTemplates", "CharacterMetadata",
            "CharacterAssignments", "CampaignCalendars", "JournalRecords", "JournalParticipants"
        };
        foreach (var table in required)
            if (!existingTables.Contains(table))
                throw Diagnostic(table, "A required source campaign table is missing.");

        var sourceIds = await ReadSourceHistoryIdsAsync(cancellationToken);
        if (!sourceIds.SequenceEqual(SourceMigrationIds, StringComparer.Ordinal))
            throw Diagnostic("__EFMigrationsHistory", "The source migration history is unknown or incomplete.");
        await ValidateSourceKeysAsync(resuming, cancellationToken);

    }

    private async Task ValidateSourceDataAsync(CancellationToken cancellationToken)
    {
        await RequireNoMismatchAsync(
            "SELECT `Id` FROM `Campaigns` WHERE `Id` <= 0 OR TRIM(`Name`) = ''",
            cancellationToken,
            "Campaigns invalid Id/Name");
        await RequireNoMismatchAsync(
            "SELECT `CampaignId`, `UserId` FROM `CampaignMembers` WHERE `IsAdmin` NOT IN (0, 1)",
            cancellationToken,
            "CampaignMembers invalid role");
        await RequireNoMismatchAsync(
            """
            SELECT t.`CampaignId` FROM `CampaignTemplates` AS t
            LEFT JOIN `Campaigns` AS c ON c.`Id` = t.`CampaignId`
            WHERE c.`Id` IS NULL
            """,
            cancellationToken,
            "CampaignTemplates orphan");
        await RequireNoMismatchAsync(
            "SELECT `Id` FROM `JournalRecords` WHERE `Kind` NOT IN (0, 1) OR `AuthorType` NOT IN (0, 1, 2)",
            cancellationToken,
            "JournalRecords invalid Kind/AuthorType");
        await RequireNoMismatchAsync(
            """
            SELECT `Id` FROM `JournalRecords`
            WHERE NOT (
                (`DeadlineYear` IS NULL AND `DeadlineMonth` IS NULL AND `DeadlineDay` IS NULL)
                OR (`DeadlineYear` IS NOT NULL AND `DeadlineMonth` IS NOT NULL AND `DeadlineDay` IS NOT NULL))
              OR (`DeadlineYear` IS NOT NULL AND `HistoricalDeadline` IS NOT NULL)
              OR (`DeadlineYear` IS NOT NULL AND
                  (`DeadlineYear` < 1 OR `DeadlineMonth` < 1 OR `DeadlineDay` < 1))
              OR LOWER(`Id`) = '00000000-0000-0000-0000-000000000000'
            """,
            cancellationToken,
            "JournalRecords invalid deadline");
        await RequireNoMismatchAsync(
            """
            SELECT p.`CampaignId`, p.`RecordId`, p.`Side`, p.`Position` FROM `JournalParticipants` AS p
            LEFT JOIN `JournalRecords` AS r ON r.`CampaignId` = p.`CampaignId` AND r.`Id` = p.`RecordId`
            LEFT JOIN `CharacterMetadata` AS c ON c.`CampaignId` = p.`CampaignId` AND c.`Id` = p.`CharacterId`
            WHERE r.`Id` IS NULL OR p.`Side` NOT IN (0, 1) OR p.`Position` < 0
               OR ((p.`CharacterId` IS NULL) = (p.`Name` IS NULL))
               OR (p.`Name` IS NOT NULL AND TRIM(p.`Name`) = '')
               OR LOWER(p.`RecordId`) = '00000000-0000-0000-0000-000000000000'
               OR LOWER(p.`CharacterId`) = '00000000-0000-0000-0000-000000000000'
               OR (p.`CharacterId` IS NOT NULL AND c.`Id` IS NULL)
            """,
            cancellationToken,
            "JournalParticipants invalid key/link");

        await StreamRowsAsync(
            """
            SELECT `CampaignId`, `RulesJson`, `CurrentYear`, `CurrentMonth`, `CurrentDay`
            FROM `CampaignCalendars` ORDER BY `CampaignId`
            """,
            reader => { _ = ReadCalendar(reader); return Task.CompletedTask; },
            cancellationToken);

        await RequireNoMismatchAsync(
            """
            SELECT c.`Id` FROM `Campaigns` AS c
            WHERE NOT EXISTS (SELECT 1 FROM `CampaignTemplates` AS t WHERE t.`CampaignId` = c.`Id`)
            """,
            cancellationToken,
            "Campaigns missing template");
    }

    private async Task ValidateSourceKeysAsync(bool resuming, CancellationToken cancellationToken)
    {
        var expected = new Dictionary<string, string[]>(StringComparer.Ordinal)
        {
            ["Campaigns"] = ["Id"],
            ["CampaignMembers"] = ["CampaignId", "UserId"],
            ["CampaignTemplates"] = ["CampaignId"],
            ["CampaignCalendars"] = ["CampaignId"],
            ["JournalRecords"] = ["Id"],
            ["JournalParticipants"] = ["CampaignId", "RecordId", "Side", "Position"],
            ["JournalStatuses"] = ["Id"]
        };
        foreach (var (table, columns) in expected)
        {
            var actual = await CampaignMigrationSql.ReadAsync(
                connection,
                """
                SELECT COLUMN_NAME
                FROM information_schema.key_column_usage
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @table AND CONSTRAINT_NAME = 'PRIMARY'
                ORDER BY ORDINAL_POSITION
                """,
                reader => reader.GetString(0),
                cancellationToken,
                new CampaignSqlParameter("@table", table, DbType.String));
            if (!actual.SequenceEqual(columns, StringComparer.Ordinal))
                throw Diagnostic($"{table} primary key", "A source table has an unsupported primary key.");
        }

        await RequireForeignKeyAsync("CampaignCalendars", ["CampaignId"], "Campaigns", ["Id"], "CASCADE", cancellationToken);
        await RequireForeignKeyAsync("JournalRecords", ["CampaignId"], "Campaigns", ["Id"], "RESTRICT", cancellationToken);
        await RequireForeignKeyAsync(
            "JournalRecords", ["CampaignId", "StatusId"], "JournalStatuses", ["CampaignId", "Id"], "RESTRICT",
            cancellationToken);
        await RequireForeignKeyAsync(
            "JournalParticipants", ["CampaignId", "RecordId"], "JournalRecords", ["CampaignId", "Id"], "CASCADE",
            cancellationToken);
        await RequireForeignKeyAsync(
            "CharacterAssignments", ["CampaignId", "CharacterId"], "CharacterMetadata", ["CampaignId", "Id"], "RESTRICT",
            cancellationToken);
        if (!resuming)
        {
            await RequireForeignKeyAsync(
                "JournalParticipants", ["CampaignId", "CharacterId"], "CharacterMetadata", ["CampaignId", "Id"], "RESTRICT",
                cancellationToken);
            await RequireForeignKeyAsync(
                "CharacterAssignments", ["CampaignId", "UserId"], "CampaignMembers", ["CampaignId", "UserId"], "RESTRICT",
                cancellationToken);
        }
    }

    private async Task RequireForeignKeyAsync(
        string table,
        string[] columns,
        string principalTable,
        string[] principalColumns,
        string deleteRule,
        CancellationToken cancellationToken)
    {
        var matches = (await ReadForeignKeysAsync(table, cancellationToken))
            .Where(link => link.Columns.SequenceEqual(columns, StringComparer.Ordinal) &&
                           string.Equals(link.PrincipalTable, principalTable, StringComparison.OrdinalIgnoreCase) &&
                           link.PrincipalColumns.SequenceEqual(principalColumns, StringComparer.Ordinal) &&
                           string.Equals(link.DeleteRule, deleteRule, StringComparison.Ordinal))
            .ToArray();
        if (matches.Length != 1)
            throw Diagnostic($"{table} FK", "A required source foreign key is missing or incompatible.");
    }

    private async Task ValidateDetachedRetryAsync(
        IReadOnlySet<string> targetTables,
        bool resuming,
        CancellationToken cancellationToken)
    {
        foreach (var table in new[] { "JournalParticipants", "CharacterCatalogEntries", "CatalogAdditionReceipts" })
        {
            if (!await TableExistsAsync(table, cancellationToken))
                continue;
            var hasCharacterLink = (await ReadForeignKeysAsync(table, cancellationToken))
                .Any(link => string.Equals(link.PrincipalTable, "CharacterMetadata", StringComparison.OrdinalIgnoreCase));
            if (hasCharacterLink)
                continue;
            if (!resuming || targetTables.Count == 0)
                throw Diagnostic($"{table}.CharacterMetadata FK", "An archived character link is detached without a started migration retry.");

            var rebound = (await CampaignMigrationSql.ReadAsync(
                connection,
                """
                SELECT COUNT(*)
                FROM information_schema.key_column_usage
                WHERE TABLE_SCHEMA = DATABASE()
                  AND ((TABLE_NAME = 'CampaignTemplates' AND REFERENCED_TABLE_NAME = 'Campaign')
                    OR (TABLE_NAME = 'CharacterAssignments' AND REFERENCED_TABLE_NAME = 'CampaignMember'))
                """,
                reader => reader.GetInt64(0),
                cancellationToken)).Single();
            if (rebound == 0)
                throw Diagnostic($"{table}.CharacterMetadata FK", "The detached archived link is not part of a recognized rebind retry.");
        }
    }

    private async Task<string[]> ReadSourceHistoryIdsAsync(CancellationToken cancellationToken) =>
        (await CampaignMigrationSql.ReadAsync(
            connection,
            "SELECT `MigrationId` FROM `__EFMigrationsHistory` ORDER BY `MigrationId`",
            reader => reader.GetString(0),
            cancellationToken)).ToArray();

    private async Task<string[]> ReadTargetHistoryIdsAsync(CancellationToken cancellationToken) =>
        (await CampaignMigrationSql.ReadAsync(
            connection,
            "SELECT `MigrationId` FROM `__CampaignMigrationsHistory` ORDER BY `MigrationId`",
            reader => reader.GetString(0),
            cancellationToken)).ToArray();

    private async Task RequireEmptyControlTableAsync(CancellationToken cancellationToken)
    {
        var count = await CampaignMigrationSql.ScalarAsync(
            connection, "SELECT COUNT(*) FROM `DataMigration`", cancellationToken);
        if (Convert.ToInt64(count, System.Globalization.CultureInfo.InvariantCulture) != 0)
            throw Diagnostic("DataMigration", "Campaign migration history exists without a recorded started step.");
    }

    private async Task<long> ReadAutoIncrementAsync(string table, CancellationToken cancellationToken)
    {
        await CampaignMigrationSql.ExecuteAsync(connection, "SET SESSION information_schema_stats_expiry = 0", cancellationToken);
        var value = await CampaignMigrationSql.ScalarAsync(
            connection,
            "SELECT AUTO_INCREMENT FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = @table",
            cancellationToken,
            new CampaignSqlParameter("@table", table, DbType.String));
        return value is null or DBNull
            ? throw Diagnostic($"{table}.AUTO_INCREMENT", "The campaign allocator value is unavailable.")
            : Convert.ToInt64(value, System.Globalization.CultureInfo.InvariantCulture);
    }

    private async Task<bool> CaptureFilesAsync(CancellationToken cancellationToken)
    {
        preflightFiles.Clear();
        var root = Path.GetFullPath(worldContentOptions.Value.RootPath);
        FileAttributes attributes;
        try
        {
            attributes = File.GetAttributes(root);
        }
        catch (FileNotFoundException) when (allowMissingWorldContentRoot)
        {
            RequireAccessibleParent(root);
            return false;
        }
        catch (DirectoryNotFoundException) when (allowMissingWorldContentRoot)
        {
            RequireAccessibleParent(root);
            return false;
        }
        catch (FileNotFoundException)
        {
            throw Diagnostic("WorldContent:RootPath", "The configured campaign file root is unavailable.");
        }
        catch (DirectoryNotFoundException)
        {
            throw Diagnostic("WorldContent:RootPath", "The configured campaign file root is unavailable.");
        }

        if ((attributes & FileAttributes.Directory) == 0)
            throw Diagnostic("WorldContent:RootPath", "The configured campaign file root is not a directory.");

        foreach (var file in Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories).Order(StringComparer.Ordinal))
        {
            cancellationToken.ThrowIfCancellationRequested();
            var relative = Path.GetRelativePath(root, file).Replace('\\', '/');
            await using var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, true);
            var digest = Convert.ToHexString(await SHA256.HashDataAsync(stream, cancellationToken));
            preflightFiles.Add(relative, digest);
        }
        return true;
    }

    private async Task ValidateFilesAsync(CancellationToken cancellationToken)
    {
        var expected = preflightFiles.ToArray();
        var rootWasPresent = preflightRootExists;
        var rootIsPresent = await CaptureFilesAsync(cancellationToken);
        if (rootWasPresent != rootIsPresent || expected.Length != preflightFiles.Count ||
            expected.Any(pair => !preflightFiles.TryGetValue(pair.Key, out var actual) ||
                                 !string.Equals(pair.Value, actual, StringComparison.Ordinal)))
            throw Diagnostic("WorldContent:RootPath", "Campaign files changed during migration verification.");
    }

    private static void RequireAccessibleParent(string root)
    {
        var parent = Path.GetDirectoryName(root);
        if (string.IsNullOrEmpty(parent))
            throw Diagnostic("WorldContent:RootPath", "The configured campaign file root is unavailable.");
        var attributes = File.GetAttributes(parent);
        if ((attributes & FileAttributes.Directory) == 0)
            throw Diagnostic("WorldContent:RootPath", "The configured campaign file root parent is not a directory.");
    }

    private async Task CaptureSourceSqlAsync(
        IEnumerable<string> tables,
        CancellationToken cancellationToken)
    {
        preflightSql.Clear();
        foreach (var table in tables.Order(StringComparer.Ordinal))
            preflightSql.Add(table, await HashTableAsync(connection, table, cancellationToken));
    }

    private async Task ValidateSourceSqlAsync(CancellationToken cancellationToken)
    {
        foreach (var (table, expected) in preflightSql)
            if (await HashTableAsync(connection, table, cancellationToken) != expected)
                throw Diagnostic($"{table} row key", "Source or retained SQL content changed during migration.");
    }

    private async Task CaptureMongoAsync(CancellationToken cancellationToken)
    {
        preflightMongo.Clear();
        foreach (var collectionName in RetainedCollectionsV1)
            preflightMongo.Add(collectionName, await HashMongoCollectionAsync(mongo, collectionName, cancellationToken));
    }

    internal static async Task<(long Count, string Digest)> HashMongoCollectionAsync(
        IMongoDatabase mongo,
        string collectionName,
        CancellationToken cancellationToken)
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var collection = mongo.GetCollection<BsonDocument>(collectionName);
        using var cursor = await collection.Find(FilterDefinition<BsonDocument>.Empty)
            .Sort(Builders<BsonDocument>.Sort.Ascending("_id"))
            .ToCursorAsync(cancellationToken);
        long count = 0;
        while (await cursor.MoveNextAsync(cancellationToken))
        foreach (var document in cursor.Current)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var bytes = document.ToBson();
            hash.AppendData(Encoding.UTF8.GetBytes($"{bytes.Length}:"));
            hash.AppendData(bytes);
            count++;
        }
        return (count, Convert.ToHexString(hash.GetHashAndReset()));
    }

    private async Task ValidateMongoAsync(CancellationToken cancellationToken)
    {
        var expected = preflightMongo.ToArray();
        await CaptureMongoAsync(cancellationToken);
        if (expected.Length != preflightMongo.Count ||
            expected.Any(pair => !preflightMongo.TryGetValue(pair.Key, out var actual) || actual != pair.Value))
            throw Diagnostic("campaign-owned Mongo collections", "Retained Mongo content changed during migration verification.");
    }

    internal static async Task<(long Count, string Digest)> HashTableAsync(
        DbConnection connection,
        string table,
        CancellationToken cancellationToken)
    {
        var keys = await CampaignMigrationSql.ReadAsync(
            connection,
            """
            SELECT COLUMN_NAME
            FROM information_schema.key_column_usage
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @table AND CONSTRAINT_NAME = 'PRIMARY'
            ORDER BY ORDINAL_POSITION
            """,
            reader => reader.GetString(0),
            cancellationToken,
            new CampaignSqlParameter("@table", table, DbType.String));
        if (keys.Count == 0)
            throw Diagnostic($"{table} primary key", "A source table has no inspectable primary key.");

        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        await using var command = connection.CreateCommand();
        command.CommandText = $"SELECT * FROM `{table.Replace("`", "``", StringComparison.Ordinal)}` " +
                              $"ORDER BY {string.Join(", ", keys.Select(key => $"`{key.Replace("`", "``", StringComparison.Ordinal)}`"))}";
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        long count = 0;
        while (await reader.ReadAsync(cancellationToken))
        {
            cancellationToken.ThrowIfCancellationRequested();
            for (var index = 0; index < reader.FieldCount; index++)
            {
                var value = reader.IsDBNull(index)
                    ? null
                    : Convert.ToString(reader.GetValue(index), System.Globalization.CultureInfo.InvariantCulture) ?? string.Empty;
                var bytes = Encoding.UTF8.GetBytes(value is null ? "N;" : $"V{value.Length}:{value};");
                hash.AppendData(bytes);
            }
            count++;
        }
        return (count, Convert.ToHexString(hash.GetHashAndReset()));
    }

    private static CampaignMigrationDiagnosticException Diagnostic(string key, string reason) =>
        new($"{reason} Key: {key}.");
}

internal sealed class CampaignMigrationDiagnosticException(string message) : InvalidOperationException(message);
