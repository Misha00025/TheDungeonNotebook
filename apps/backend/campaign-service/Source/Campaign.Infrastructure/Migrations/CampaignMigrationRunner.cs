using System.Data;
using System.Data.Common;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Options;
using MongoDB.Driver;
using Tdn.Campaigns.Configuration;
using Tdn.Campaigns.WorldContent;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed class CampaignMigrationRunner(
    CampaignDbContext db,
    IServiceProvider services,
    IOptions<CampaignDatabaseOptions> databaseOptions,
    ILogger<CampaignMigrationRunner> logger)
{
    private const string DataMigrationTable = "DataMigration";
    private const string EfHistoryTable = "__CampaignMigrationsHistory";
    private static readonly MigrationPlan[] Steps =
    [
        new(CampaignCalendarJournalStep.Id, CampaignCalendarJournalStep.EfMigrationId),
        new(WorldSystemMaterialsStep.Id, WorldSystemMaterialsStep.EfMigrationId)
    ];
    private static readonly string[] EfMigrationIds = Steps.Select(step => step.EfMigrationId).ToArray();

    public async Task RunAsync(CancellationToken cancellationToken)
    {
        ValidatePackagedSteps();
        var connection = db.Database.GetDbConnection();
        string? lockName = null;
        var currentStepId = "startup";
        var lockAcquired = false;
        try
        {
            await db.Database.OpenConnectionAsync(cancellationToken);
            var databaseName = await ReadDatabaseNameAsync(connection, cancellationToken);
            lockName = GetLockName(databaseName);
            await AcquireLockAsync(connection, lockName, cancellationToken);
            lockAcquired = true;
            await AssertLockOwnedAsync(connection, lockName, cancellationToken);

            var dataMigrationTableExists = await TableExistsAsync(
                connection,
                DataMigrationTable,
                cancellationToken);
            var efHistory = await ReadEfHistoryAsync(connection, requireTable: false, cancellationToken);
            IReadOnlyList<DataMigrationRecord> records = dataMigrationTableExists
                ? await ReadDataMigrationAsync(connection, cancellationToken)
                : Array.Empty<DataMigrationRecord>();
            var completedCount = ValidateDataMigrationPrefix(records);
            ValidateHistoryPair(records, efHistory, completedCount);
            if (records.Count == 0 && (efHistory.Exists || efHistory.Ids.Count != 0))
                throw new InvalidOperationException("Target EF history exists without owned data-migration history.");

            if (!databaseOptions.Value.ApplyMigrations)
            {
                if (completedCount != Steps.Length || records.Count != Steps.Length || efHistory.Ids.Count != Steps.Length)
                    throw new InvalidOperationException("Migrations are disabled and the campaign database is not fully current.");
                foreach (var step in Steps)
                    logger.LogInformation("Campaign data migration {MigrationId} skipped; history is current.", step.Id);
                return;
            }

            for (var index = 0; index < completedCount; index++)
            {
                logger.LogInformation("Campaign data migration {MigrationId} skipped; already applied.", Steps[index].Id);
            }

            for (var index = completedCount; index < Steps.Length; index++)
            {
                await AssertLockOwnedAsync(connection, lockName, cancellationToken);
                var plan = Steps[index];
                currentStepId = plan.Id;
                var step = ResolveStep(plan.Id);
                var existing = records.SingleOrDefault(record => record.Id == plan.Id);

                await AssertLockOwnedAsync(connection, lockName, cancellationToken);
                var mode = await step.PreflightAsync(existing?.SourceKind, cancellationToken);
                if (existing is not null && !string.Equals(mode, existing.SourceKind, StringComparison.Ordinal))
                    throw new InvalidOperationException("Campaign migration preflight disagrees with its recorded mode.");
                if (index == 0 ? mode is not ("empty" or "upgrade") : mode != "upgrade")
                    throw new InvalidOperationException("Campaign migration preflight returned an unsupported source mode.");
                if (index == 0 && mode == "upgrade")
                {
                    await AssertLockOwnedAsync(connection, lockName, cancellationToken);
                    await (step.CaptureSourceNextCampaignIdAsync
                        ?? throw new InvalidOperationException("Campaign migration source capture is not configured."))(cancellationToken);
                }

                if (!dataMigrationTableExists)
                {
                    await AssertLockOwnedAsync(connection, lockName, cancellationToken);
                    await CreateDataMigrationTableAsync(connection, cancellationToken);
                    await ValidateDataMigrationTableAsync(connection, cancellationToken);
                    dataMigrationTableExists = true;
                }

                if (existing is null)
                {
                    await AssertLockOwnedAsync(connection, lockName, cancellationToken);
                    await CampaignMigrationSql.ExecuteAsync(
                        connection,
                        $"INSERT INTO `{DataMigrationTable}` (`Id`, `SourceKind`, `AppliedAt`) VALUES (@id, @sourceKind, NULL)",
                        cancellationToken,
                        new CampaignSqlParameter("@id", plan.Id, DbType.String),
                        new CampaignSqlParameter("@sourceKind", mode, DbType.String));
                }

                logger.LogInformation("Campaign data migration {MigrationId} started.", plan.Id);
                await AssertLockOwnedAsync(connection, lockName, cancellationToken);
                await step.PrepareSchemaAsync(mode, cancellationToken);
                await AssertLockOwnedAsync(connection, lockName, cancellationToken);
                await step.CopyAsync(mode, cancellationToken);
                await AssertLockOwnedAsync(connection, lockName, cancellationToken);
                await step.RebindAsync(mode, cancellationToken);
                await AssertLockOwnedAsync(connection, lockName, cancellationToken);
                await step.RecordEfBaselineAsync(cancellationToken);
                await AssertLockOwnedAsync(connection, lockName, cancellationToken);
                await step.VerifyAsync(mode, cancellationToken);
                await AssertLockOwnedAsync(connection, lockName, cancellationToken);

                var currentEfHistory = await ReadEfHistoryAsync(connection, requireTable: true, cancellationToken);
                var expectedEfCount = index + 1;
                if (currentEfHistory.Ids.Count != expectedEfCount ||
                    !currentEfHistory.Ids.SequenceEqual(EfMigrationIds.Take(expectedEfCount), StringComparer.Ordinal))
                    throw new InvalidOperationException("Campaign data migration completed without its target EF baseline.");
                await MarkAppliedAsync(connection, lockName, plan.Id, mode, cancellationToken);
                logger.LogInformation("Campaign data migration {MigrationId} applied.", plan.Id);

                records = await ReadDataMigrationAsync(connection, cancellationToken);
                completedCount = ValidateDataMigrationPrefix(records);
                efHistory = await ReadEfHistoryAsync(connection, requireTable: true, cancellationToken);
                ValidateHistoryPair(records, efHistory, completedCount);
                if (completedCount != index + 1)
                    throw new InvalidOperationException("Campaign migration predecessor completion was not confirmed.");
            }

            var finalRecords = await ReadDataMigrationAsync(connection, cancellationToken);
            var finalEfHistory = await ReadEfHistoryAsync(connection, requireTable: true, cancellationToken);
            if (ValidateDataMigrationPrefix(finalRecords) != Steps.Length ||
                finalRecords.Count != Steps.Length ||
                finalEfHistory.Ids.Count != Steps.Length)
                throw new InvalidOperationException("Campaign migration chain is not fully applied.");
            ValidateHistoryPair(finalRecords, finalEfHistory, Steps.Length);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception exception)
        {
            var errorType = exception.GetType().Name;
            var diagnostic = exception is CampaignMigrationDiagnosticException
                ? exception.Message
                : $"Campaign migration {currentStepId} failed ({errorType}).";
            logger.LogError(
                "Campaign migration {MigrationId} failed ({ErrorType}): {Diagnostic}",
                currentStepId,
                errorType,
                diagnostic);
            throw new InvalidOperationException(diagnostic);
        }
        finally
        {
            if (lockAcquired && lockName is not null && connection.State == ConnectionState.Open)
            {
                try
                {
                    var released = await CampaignMigrationSql.ScalarAsync(
                        connection,
                        "SELECT RELEASE_LOCK(@lockName)",
                        CancellationToken.None,
                        new CampaignSqlParameter("@lockName", lockName, DbType.String));
                    if (Convert.ToInt32(released, System.Globalization.CultureInfo.InvariantCulture) != 1)
                        throw new InvalidOperationException("The campaign migration lock was not released.");
                }
                catch (Exception exception)
                {
                    var errorType = exception.GetType().Name;
                    logger.LogError(
                        "Campaign migration {MigrationId} lock release failed ({ErrorType}).",
                        currentStepId,
                        errorType);
                    throw new InvalidOperationException(
                        $"Campaign migration {currentStepId} lock release failed ({errorType}).");
                }
            }
        }
    }

    private void ValidatePackagedSteps()
    {
        var actual = db.GetService<IMigrationsAssembly>().Migrations.Keys.OrderBy(id => id, StringComparer.Ordinal).ToArray();
        if (!actual.SequenceEqual(EfMigrationIds.OrderBy(id => id, StringComparer.Ordinal), StringComparer.Ordinal))
            throw new InvalidOperationException("The packaged target EF migration list does not match the data-migration plan.");
    }

    private MigrationStep ResolveStep(string id)
    {
        if (id == CampaignCalendarJournalStep.Id)
        {
            var step = services.GetRequiredService<CampaignCalendarJournalStep>();
            return new MigrationStep(
                step.PreflightAsync,
                step.PrepareSchemaAsync,
                step.CopyAsync,
                step.RebindAsync,
                step.RecordEfBaselineAsync,
                step.VerifyAsync,
                step.CaptureSourceNextCampaignIdAsync);
        }

        if (id == WorldSystemMaterialsStep.Id)
        {
            var step = services.GetRequiredService<WorldSystemMaterialsStep>();
            return new MigrationStep(
                step.PreflightAsync,
                step.PrepareSchemaAsync,
                step.CopyAsync,
                step.RebindAsync,
                step.RecordEfBaselineAsync,
                step.VerifyAsync,
                null);
        }

        throw new InvalidOperationException("Campaign migration step is not packaged.");
    }

    private static void ValidateHistoryPair(
        IReadOnlyList<DataMigrationRecord> records,
        TargetEfHistory history,
        int completedCount)
    {
        ValidateEfHistoryPrefix(history);
        var hasStartedStep = records.Count == completedCount + 1;
        var allowedCount = completedCount + (hasStartedStep ? 1 : 0);
        if (history.Ids.Count != completedCount &&
            !(hasStartedStep && history.Ids.Count == allowedCount &&
              string.Equals(history.Ids[^1], Steps[completedCount].EfMigrationId, StringComparison.Ordinal)))
            throw new InvalidOperationException("Data and target EF migration histories are not a matching prefix.");
    }

    private static async Task<string> ReadDatabaseNameAsync(
        DbConnection connection,
        CancellationToken cancellationToken)
    {
        var value = await CampaignMigrationSql.ScalarAsync(
            connection,
            "SELECT DATABASE()",
            cancellationToken);
        if (value is not string databaseName || string.IsNullOrWhiteSpace(databaseName))
            throw new InvalidOperationException("The campaign database name could not be resolved.");
        return databaseName;
    }

    private static string GetLockName(string databaseName)
    {
        var digest = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(databaseName)));
        return $"tdn-campaign-{digest[..48]}";
    }

    private static async Task AcquireLockAsync(
        DbConnection connection,
        string lockName,
        CancellationToken cancellationToken)
    {
        while (true)
        {
            var result = await CampaignMigrationSql.ScalarAsync(
                connection,
                "SELECT GET_LOCK(@lockName, 1)",
                cancellationToken,
                new CampaignSqlParameter("@lockName", lockName, DbType.String));
            if (result is null)
                throw new InvalidOperationException("The campaign migration lock request failed.");
            var acquired = Convert.ToInt32(result, System.Globalization.CultureInfo.InvariantCulture);
            if (acquired == 1)
                return;
            if (acquired != 0)
                throw new InvalidOperationException("The campaign migration lock request returned an invalid result.");
            await Task.Delay(TimeSpan.FromMilliseconds(200), cancellationToken);
        }
    }

    private static async Task AssertLockOwnedAsync(
        DbConnection connection,
        string lockName,
        CancellationToken cancellationToken)
    {
        var value = await CampaignMigrationSql.ScalarAsync(
            connection,
            "SELECT IS_USED_LOCK(@lockName) = CONNECTION_ID()",
            cancellationToken,
            new CampaignSqlParameter("@lockName", lockName, DbType.String));
        if (value is null || Convert.ToInt32(value, System.Globalization.CultureInfo.InvariantCulture) != 1)
            throw new InvalidOperationException("The campaign migration connection no longer owns its named lock.");
    }

    private static async Task<bool> TableExistsAsync(
        DbConnection connection,
        string tableName,
        CancellationToken cancellationToken)
    {
        var value = await CampaignMigrationSql.ScalarAsync(
            connection,
            "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = @tableName",
            cancellationToken,
            new CampaignSqlParameter("@tableName", tableName, DbType.String));
        return Convert.ToInt32(value, System.Globalization.CultureInfo.InvariantCulture) == 1;
    }

    private static async Task<IReadOnlyList<DataMigrationRecord>> ReadDataMigrationAsync(
        DbConnection connection,
        CancellationToken cancellationToken)
    {
        await ValidateDataMigrationTableAsync(connection, cancellationToken);
        return await CampaignMigrationSql.ReadAsync(
            connection,
            $"SELECT `Id`, `SourceKind`, `AppliedAt` FROM `{DataMigrationTable}` ORDER BY `Id`",
            reader => new DataMigrationRecord(
                reader.GetString(0),
                reader.GetString(1),
                reader.IsDBNull(2) ? null : DateTime.SpecifyKind(reader.GetDateTime(2), DateTimeKind.Utc)),
            cancellationToken);
    }

    private static int ValidateDataMigrationPrefix(IReadOnlyList<DataMigrationRecord> records)
    {
        if (records.Count > Steps.Length)
            throw new InvalidOperationException("Campaign data-migration history has more rows than packaged steps.");

        var byId = records.ToDictionary(record => record.Id, StringComparer.Ordinal);
        var completed = 0;
        for (var index = 0; index < records.Count; index++)
        {
            var expectedId = Steps[index].Id;
            if (!byId.TryGetValue(expectedId, out var record))
                throw new InvalidOperationException("Campaign data-migration history is not a strict ordered prefix.");
            if (index == 0 ? record.SourceKind is not ("empty" or "upgrade") : record.SourceKind != "upgrade")
                throw new InvalidOperationException("Campaign data-migration history contains an unsupported source mode.");
            if (record.AppliedAt is not null)
            {
                if (completed != index)
                    throw new InvalidOperationException("Campaign data-migration history has an out-of-order completion.");
                completed++;
            }
            else if (index != records.Count - 1)
            {
                throw new InvalidOperationException("Campaign data-migration history has multiple unfinished steps.");
            }
        }
        return completed;
    }

    private static async Task<TargetEfHistory> ReadEfHistoryAsync(
        DbConnection connection,
        bool requireTable,
        CancellationToken cancellationToken)
    {
        var exists = await TableExistsAsync(connection, EfHistoryTable, cancellationToken);
        if (!exists)
        {
            if (requireTable)
                throw new InvalidOperationException("The target EF migration history table is missing.");
            return new TargetEfHistory(false, []);
        }

        await ValidateEfHistoryTableAsync(connection, cancellationToken);
        var ids = await CampaignMigrationSql.ReadAsync(
            connection,
            $"SELECT `MigrationId` FROM `{EfHistoryTable}` ORDER BY `MigrationId`",
            reader => reader.GetString(0),
            cancellationToken);
        return new TargetEfHistory(true, ids);
    }

    private static void ValidateEfHistoryPrefix(TargetEfHistory history)
    {
        if (history.Ids.Count > EfMigrationIds.Length ||
            !history.Ids.SequenceEqual(EfMigrationIds.Take(history.Ids.Count), StringComparer.Ordinal))
            throw new InvalidOperationException("Target EF migration history is unknown or out of order.");
    }

    private static async Task ValidateDataMigrationTableAsync(
        DbConnection connection,
        CancellationToken cancellationToken)
    {
        var columns = await ReadColumnsAsync(connection, DataMigrationTable, cancellationToken);
        if (columns.Count != 3 ||
            !IsColumn(columns[0], "Id", "varchar", 100, "NO", 0) ||
            !IsColumn(columns[1], "SourceKind", "varchar", 16, "NO", 0) ||
            !IsColumn(columns[2], "AppliedAt", "datetime", null, "YES", 6))
            throw new CampaignMigrationDiagnosticException("DataMigration columns differ.");

        var primaryKeyColumns = await ReadPrimaryKeyColumnsAsync(connection, DataMigrationTable, cancellationToken);
        var indexNames = await ReadIndexNamesAsync(connection, DataMigrationTable, cancellationToken);
        if (!primaryKeyColumns.SequenceEqual(new[] { "Id" }, StringComparer.Ordinal) ||
            !indexNames.SequenceEqual(new[] { "PRIMARY" }, StringComparer.Ordinal))
            throw new CampaignMigrationDiagnosticException("DataMigration primary key/index differs.");
        await ValidateInnoDbAsync(connection, DataMigrationTable, cancellationToken);
    }

    private static async Task ValidateEfHistoryTableAsync(
        DbConnection connection,
        CancellationToken cancellationToken)
    {
        var columns = await ReadColumnsAsync(connection, EfHistoryTable, cancellationToken);
        if (columns.Count != 2 ||
            !IsColumn(columns[0], "MigrationId", "varchar", 150, "NO", 0) ||
            !IsColumn(columns[1], "ProductVersion", "varchar", 32, "NO", 0))
            throw new CampaignMigrationDiagnosticException("__CampaignMigrationsHistory columns differ.");

        var primaryKeyColumns = await ReadPrimaryKeyColumnsAsync(connection, EfHistoryTable, cancellationToken);
        var indexNames = await ReadIndexNamesAsync(connection, EfHistoryTable, cancellationToken);
        if (!primaryKeyColumns.SequenceEqual(new[] { "MigrationId" }, StringComparer.Ordinal) ||
            !indexNames.SequenceEqual(new[] { "PRIMARY" }, StringComparer.Ordinal))
            throw new CampaignMigrationDiagnosticException("__CampaignMigrationsHistory primary key/index differs.");
        await ValidateInnoDbAsync(connection, EfHistoryTable, cancellationToken);
    }

    private static async Task<IReadOnlyList<MigrationColumn>> ReadColumnsAsync(
        DbConnection connection,
        string tableName,
        CancellationToken cancellationToken) =>
        await CampaignMigrationSql.ReadAsync(
            connection,
            """
            SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, IS_NULLABLE, DATETIME_PRECISION
            FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = @tableName
            ORDER BY ORDINAL_POSITION
            """,
            reader => new MigrationColumn(
                reader.GetString(0),
                reader.GetString(1),
                reader.IsDBNull(2) ? null : reader.GetInt64(2),
                reader.GetString(3),
                reader.IsDBNull(4) ? 0 : reader.GetInt32(4)),
            cancellationToken,
            new CampaignSqlParameter("@tableName", tableName, DbType.String));

    private static bool IsColumn(
        MigrationColumn column,
        string name,
        string type,
        long? length,
        string nullable,
        int datetimePrecision) =>
        string.Equals(column.Name, name, StringComparison.Ordinal) &&
        string.Equals(column.Type, type, StringComparison.OrdinalIgnoreCase) &&
        column.Length == length &&
        string.Equals(column.Nullable, nullable, StringComparison.Ordinal) &&
        column.DatetimePrecision == datetimePrecision;

    private static async Task<IReadOnlyList<string>> ReadPrimaryKeyColumnsAsync(
        DbConnection connection,
        string tableName,
        CancellationToken cancellationToken) =>
        await CampaignMigrationSql.ReadAsync(
            connection,
            """
            SELECT COLUMN_NAME
            FROM information_schema.statistics
            WHERE table_schema = DATABASE() AND table_name = @tableName AND index_name = 'PRIMARY'
            ORDER BY SEQ_IN_INDEX
            """,
            reader => reader.GetString(0),
            cancellationToken,
            new CampaignSqlParameter("@tableName", tableName, DbType.String));

    private static async Task<IReadOnlyList<string>> ReadIndexNamesAsync(
        DbConnection connection,
        string tableName,
        CancellationToken cancellationToken) =>
        await CampaignMigrationSql.ReadAsync(
            connection,
            """
            SELECT DISTINCT INDEX_NAME
            FROM information_schema.statistics
            WHERE table_schema = DATABASE() AND table_name = @tableName
            ORDER BY INDEX_NAME
            """,
            reader => reader.GetString(0),
            cancellationToken,
            new CampaignSqlParameter("@tableName", tableName, DbType.String));

    private static async Task ValidateInnoDbAsync(
        DbConnection connection,
        string tableName,
        CancellationToken cancellationToken)
    {
        var engine = await CampaignMigrationSql.ScalarAsync(
            connection,
            "SELECT ENGINE FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = @tableName",
            cancellationToken,
            new CampaignSqlParameter("@tableName", tableName, DbType.String));
        if (!string.Equals(engine as string, "InnoDB", StringComparison.OrdinalIgnoreCase))
            throw new CampaignMigrationDiagnosticException($"{tableName} engine differs.");
    }

    private static Task CreateDataMigrationTableAsync(
        DbConnection connection,
        CancellationToken cancellationToken) =>
        CampaignMigrationSql.ExecuteAsync(
            connection,
            """
            CREATE TABLE `DataMigration` (
                `Id` varchar(100) NOT NULL,
                `SourceKind` varchar(16) NOT NULL,
                `AppliedAt` datetime(6) NULL,
                PRIMARY KEY (`Id`)
            ) ENGINE=InnoDB
            """,
            cancellationToken);

    private static async Task MarkAppliedAsync(
        DbConnection connection,
        string lockName,
        string id,
        string mode,
        CancellationToken cancellationToken)
    {
        await AssertLockOwnedAsync(connection, lockName, cancellationToken);
        try
        {
            var updated = await CampaignMigrationSql.ExecuteAsync(
                connection,
                $"UPDATE `{DataMigrationTable}` SET `AppliedAt` = @appliedAt WHERE `Id` = @id AND `AppliedAt` IS NULL",
                cancellationToken,
                new CampaignSqlParameter("@appliedAt", DateTime.UtcNow, DbType.DateTime),
                new CampaignSqlParameter("@id", id, DbType.String));
            if (updated == 1)
                return;
        }
        catch (Exception)
        {
            if (connection.State != ConnectionState.Open)
                throw new InvalidOperationException("Campaign migration completion outcome is unknown.");
        }

        await AssertLockOwnedAsync(connection, lockName, CancellationToken.None);
        var records = await ReadDataMigrationAsync(connection, CancellationToken.None);
        var record = records.SingleOrDefault(item => item.Id == id);
        if (record?.AppliedAt is null || record.SourceKind != mode)
            throw new InvalidOperationException("Campaign migration completion was not confirmed.");
    }

    private sealed record MigrationPlan(string Id, string EfMigrationId);
    private sealed record MigrationStep(
        Func<string?, CancellationToken, Task<string>> PreflightAsync,
        Func<string, CancellationToken, Task> PrepareSchemaAsync,
        Func<string, CancellationToken, Task> CopyAsync,
        Func<string, CancellationToken, Task> RebindAsync,
        Func<CancellationToken, Task> RecordEfBaselineAsync,
        Func<string, CancellationToken, Task> VerifyAsync,
        Func<CancellationToken, Task>? CaptureSourceNextCampaignIdAsync);
    private sealed record DataMigrationRecord(string Id, string SourceKind, DateTime? AppliedAt);
    private sealed record TargetEfHistory(bool Exists, IReadOnlyList<string> Ids);
    private sealed record MigrationColumn(
        string Name,
        string Type,
        long? Length,
        string Nullable,
        int DatetimePrecision);
}
