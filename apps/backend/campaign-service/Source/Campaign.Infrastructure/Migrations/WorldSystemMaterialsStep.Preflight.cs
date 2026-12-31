using System.Data;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore.Infrastructure;
using MongoDB.Bson;
using MongoDB.Driver;
using Tdn.Campaigns.Materials;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed partial class WorldSystemMaterialsStep
{
    internal async partial Task<string> PreflightAsync(string? recordedMode, CancellationToken cancellationToken)
    {
        if (recordedMode is not null and not "upgrade")
            throw Diagnostic("DataMigration.SourceKind", "The material migration source mode is unsupported.");

        resuming = recordedMode is not null;
        var dataRows = await CampaignMigrationSql.ReadAsync(
            Connection,
            "SELECT `SourceKind`, `AppliedAt` FROM `DataMigration` WHERE `Id` = @id",
            reader => (Mode: reader.GetString(0), Applied: !reader.IsDBNull(1)),
            cancellationToken,
            new CampaignSqlParameter("@id", Id, DbType.String));
        if (dataRows.Count != (resuming ? 1 : 0) ||
            dataRows.Any(row => row.Mode != "upgrade" || row.Applied))
            throw Diagnostic("DataMigration.002_WorldSystemMaterials", "The material migration durable state differs.");

        var history = await db.GetService<Microsoft.EntityFrameworkCore.Migrations.IHistoryRepository>()
            .GetAppliedMigrationsAsync(cancellationToken);
        var ids = history.Select(row => row.MigrationId).ToArray();
        hadEfBaseline = ids.Contains(EfMigrationId, StringComparer.Ordinal);
        if (!ids.SequenceEqual(
                hadEfBaseline
                    ? new[] { CampaignCalendarJournalStep.EfMigrationId, EfMigrationId }
                    : new[] { CampaignCalendarJournalStep.EfMigrationId },
                StringComparer.Ordinal))
            throw Diagnostic("__CampaignMigrationsHistory", "The material EF history is not the expected predecessor pair.");
        var assembly = db.GetService<Microsoft.EntityFrameworkCore.Migrations.IMigrationsAssembly>();
        var expectedIds = hadEfBaseline
            ? new[] { CampaignCalendarJournalStep.EfMigrationId, EfMigrationId }
            : new[] { CampaignCalendarJournalStep.EfMigrationId };
        for (var index = 0; index < expectedIds.Length; index++)
        {
            if (!assembly.Migrations.TryGetValue(expectedIds[index], out var migrationType))
                throw Diagnostic(expectedIds[index], "A packaged EF migration is unavailable.");
            var migration = assembly.CreateMigration(migrationType, db.Database.ProviderName
                ?? throw Diagnostic("campaign EF provider", "The provider is unavailable."));
            var version = migration.TargetModel.FindAnnotation("ProductVersion")?.Value as string ?? "9.0.11";
            if (history[index].ProductVersion != version)
                throw Diagnostic("__CampaignMigrationsHistory", "A material predecessor product version differs.");
        }

        if (!await TableExistsAsync("WorldMaterials", cancellationToken))
            throw Diagnostic("WorldMaterials", "The live Stage 1 source table is missing.");
        await schema.ValidateWorldMaterialsTableShapeAsync(cancellationToken);
        var sourceForeignKeyName = await schema.GetWorldMaterialsCampaignForeignKeyNameAsync(
            allowMissing: resuming,
            cancellationToken);
        if (hadEfBaseline && sourceForeignKeyName is not null)
            throw Diagnostic("WorldMaterials foreign key", "The source relationship remains after EF baseline recording.");
        await schema.ValidateNoMaterialInboundForeignKeysAsync(cancellationToken);
        var sourceFk = sourceForeignKeyName is not null;

        var targetsExist = await TableExistsAsync("WorldMaterial", cancellationToken) ||
                           await TableExistsAsync("SystemMaterial", cancellationToken);
        if (targetsExist && !resuming)
            throw Diagnostic("material target tables", "Target tables exist without migration ownership.");
        if (targetsExist)
            await ValidateTargetShapesAsync(hadEfBaseline || !sourceFk, cancellationToken);

        source.Clear();
        await ReadAndValidateSourceAsync(cancellationToken);
        await ValidateSettingsCollectionsEmptyAsync(cancellationToken);
        await CaptureSourceFilesAsync(cancellationToken);
        _ = await ValidateLiveRootAsync(cancellationToken);
        if (!resuming && hadLiveFiles)
            throw Diagnostic("WorldContent:RootPath/content", "Live material files exist without migration ownership.");

        var requireFull = hadEfBaseline || !sourceFk;
        await ValidateRowsAsync(requireComplete: requireFull || hadLiveFiles, cancellationToken);
        await ValidateFilesAsync(requireComplete: requireFull, cancellationToken);
        return "upgrade";
    }

    private bool hadLiveFiles;

    private async Task ReadAndValidateSourceAsync(CancellationToken cancellationToken)
    {
        var current = new Dictionary<Guid, SourceMaterial>();
        await using var command = Connection.CreateCommand();
        command.CommandText =
            """
            SELECT s.`Id`, s.`CampaignId`, s.`Scope`, s.`Kind`, s.`Title`, s.`Description`, s.`Tags`, s.`IsPublished`,
                   c.`Id`
            FROM `WorldMaterials` AS s
            LEFT JOIN `Campaign` AS c ON c.`Id` = s.`CampaignId`
            """;
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
        {
            var id = reader.GetGuid(0);
            var campaignId = reader.GetInt32(1);
            var scope = reader.GetString(2);
            var kind = reader.GetString(3);
            var title = reader.GetString(4);
            var description = reader.GetString(5);
            var rawTags = reader.GetString(6);
            var isPublic = reader.GetBoolean(7);
            if (reader.IsDBNull(8))
                throw Diagnostic($"WorldMaterials materialId={FormatGuid(id)}", "The source campaign owner is unavailable.");
            if (id == Guid.Empty || campaignId <= 0 ||
                !TypeKeys.TryGetValue((scope, kind), out var typeKey) ||
                string.IsNullOrWhiteSpace(title))
                throw Diagnostic($"WorldMaterials materialId={FormatGuid(id)}", "The source material has invalid identifiers or values.");
            string[] tags;
            try
            {
                tags = JsonSerializer.Deserialize<string[]>(rawTags)
                    ?? throw new JsonException();
            }
            catch (JsonException)
            {
                throw Diagnostic($"WorldMaterials materialId={FormatGuid(id)}", "The source tags are not a string array.");
            }
            if (tags.Any(tag => string.IsNullOrEmpty(tag)) ||
                current.ContainsKey(id))
                throw Diagnostic($"WorldMaterials materialId={FormatGuid(id)}", "The source tags or key are invalid.");
            current.Add(id, new SourceMaterial(id, campaignId, scope, kind, title, description, typeKey, tags, isPublic));
        }
        if (sourceCaptured && (source.Count != current.Count ||
            source.Any(pair => !current.TryGetValue(pair.Key, out var item) || !SameSource(pair.Value, item))))
            throw Diagnostic("WorldMaterials", "The source metadata changed during migration.");
        if (!sourceCaptured)
        {
            foreach (var pair in current)
                source.Add(pair.Key, pair.Value);
            sourceCaptured = true;
        }
    }

    private static bool SameSource(SourceMaterial left, SourceMaterial right) =>
        left.Id == right.Id && left.CampaignId == right.CampaignId &&
        string.Equals(left.Scope, right.Scope, StringComparison.Ordinal) &&
        string.Equals(left.Kind, right.Kind, StringComparison.Ordinal) &&
        string.Equals(left.Title, right.Title, StringComparison.Ordinal) &&
        string.Equals(left.Description, right.Description, StringComparison.Ordinal) &&
        string.Equals(left.TypeKey, right.TypeKey, StringComparison.Ordinal) &&
        left.Tags.SequenceEqual(right.Tags, StringComparer.Ordinal) &&
        left.IsPublic == right.IsPublic;

    private async Task ValidateTargetShapesAsync(bool requireComplete, CancellationToken cancellationToken)
    {
        var migration = GetTargetMigration();
        var indexes = migration.UpOperations.OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.CreateIndexOperation>()
            .ToArray();
        foreach (var table in migration.UpOperations.OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.CreateTableOperation>())
            if (await TableExistsAsync(table.Name, cancellationToken))
                await schema.ValidateMaterialTargetTableShapeAsync(
                    table,
                    indexes.Where(index => index.Table == table.Name).ToArray(),
                    requireComplete,
                    cancellationToken);
    }

    private async Task ValidateSettingsCollectionsEmptyAsync(CancellationToken cancellationToken)
    {
        foreach (var area in new[] { MaterialArea.World, MaterialArea.System })
        {
            var name = MongoMaterialSettingsStore.CollectionName(area);
            try
            {
                if (await mongo.GetCollection<BsonDocument>(name)
                        .Find(FilterDefinition<BsonDocument>.Empty).Limit(1).AnyAsync(cancellationToken))
                    throw Diagnostic(name, "Seeded material settings are not permitted.");
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (CampaignMigrationDiagnosticException)
            {
                throw;
            }
            catch (Exception)
            {
                throw Diagnostic(name, "Material settings storage is unavailable.");
            }
        }
    }

    private async Task<bool> TableExistsAsync(string table, CancellationToken cancellationToken)
    {
        var value = await CampaignMigrationSql.ScalarAsync(
            Connection,
            "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = @table",
            cancellationToken,
            new CampaignSqlParameter("@table", table, DbType.String));
        return Convert.ToInt32(value, System.Globalization.CultureInfo.InvariantCulture) == 1;
    }

    private static async Task<string> HashFileAsync(string path, CancellationToken cancellationToken)
    {
        try
        {
            var attributes = File.GetAttributes(path);
            if ((attributes & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0)
                throw new IOException();
            await using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, true);
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            var buffer = new byte[81920];
            var decoder = new UTF8Encoding(false, true).GetDecoder();
            var chars = new char[Encoding.UTF8.GetMaxCharCount(buffer.Length)];
            while (true)
            {
                var read = await stream.ReadAsync(buffer, cancellationToken);
                if (read == 0)
                    break;
                decoder.Convert(buffer, 0, read, chars, 0, chars.Length, false, out _, out _, out _);
                hash.AppendData(buffer, 0, read);
            }
            decoder.Convert(Array.Empty<byte>(), 0, 0, chars, 0, chars.Length, true, out _, out _, out _);
            return Convert.ToHexString(hash.GetHashAndReset());
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or DecoderFallbackException)
        {
            throw Diagnostic("WorldContent:RootPath", "A material document is unreadable or is not valid UTF-8.");
        }
    }

    private static async Task<string> HashSourceAndCheckTempPrefixAsync(
        string sourcePath,
        string? tempPath,
        CancellationToken cancellationToken)
    {
        try
        {
            await using var sourceStream = new FileStream(
                sourcePath, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, true);
            await using var tempStream = tempPath is null
                ? null
                : new FileStream(tempPath, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, true);
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            var sourceBuffer = new byte[81920];
            var tempBuffer = new byte[81920];
            var remainingPrefix = tempStream?.Length ?? 0;
            var decoder = new UTF8Encoding(false, true).GetDecoder();
            var chars = new char[Encoding.UTF8.GetMaxCharCount(sourceBuffer.Length)];
            while (true)
            {
                var read = await sourceStream.ReadAsync(sourceBuffer, cancellationToken);
                if (read == 0)
                    break;
                decoder.Convert(sourceBuffer, 0, read, chars, 0, chars.Length, false, out _, out _, out _);
                hash.AppendData(sourceBuffer, 0, read);
                if (remainingPrefix == 0)
                    continue;
                var compareCount = (int)Math.Min(read, remainingPrefix);
                var tempRead = 0;
                while (tempRead < compareCount)
                {
                    var count = await tempStream!.ReadAsync(
                        tempBuffer.AsMemory(tempRead, compareCount - tempRead), cancellationToken);
                    if (count == 0)
                        throw new InvalidDataException();
                    tempRead += count;
                }
                if (!sourceBuffer.AsSpan(0, compareCount).SequenceEqual(tempBuffer.AsSpan(0, compareCount)))
                    throw new InvalidDataException();
                remainingPrefix -= compareCount;
            }
            decoder.Convert(Array.Empty<byte>(), 0, 0, chars, 0, chars.Length, true, out _, out _, out _);
            if (remainingPrefix != 0)
                throw new InvalidDataException();
            return Convert.ToHexString(hash.GetHashAndReset());
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or DecoderFallbackException)
        {
            throw Diagnostic("WorldContent:RootPath", "A source material document or migration temporary is unreadable or differs.");
        }
    }
}
