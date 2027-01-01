using System.Data;
using MongoDB.Bson;
using MongoDB.Driver;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed partial class CharactersAndGameSystemStep
{
    private static readonly IReadOnlyDictionary<string, string> OutputCollections =
        new Dictionary<string, string>(StringComparer.Ordinal)
        {
            [CharactersAndGameSystemConversion.TemplateSource] = CampaignMongoFormatV3.TemplateCollection,
            [CharactersAndGameSystemConversion.CharacterSource] = CampaignMongoFormatV3.CharacterCollection,
            [CharactersAndGameSystemConversion.CreatureSource] = CampaignMongoFormatV3.CreatureCollection,
            [CharactersAndGameSystemConversion.FormulaSource] = CampaignMongoFormatV3.FormulaCollection,
            [CharactersAndGameSystemConversion.ViewSource] = CampaignMongoFormatV3.ViewCollection,
            [CharactersAndGameSystemConversion.PresentationSource] = CampaignMongoFormatV3.PresentationSettingsCollection,
            [CharactersAndGameSystemConversion.SkillSource] = "keyedSkillContents",
            [CharactersAndGameSystemConversion.CharacterSkillSource] = "keyedCharacterSkillContents"
        };

    private async Task ValidateSourceAsync(CancellationToken cancellationToken)
    {
        RequireCaptured();
        foreach (var (table, expected) in sqlTablePresence)
            if (await TableExistsAsync(table, cancellationToken) != expected)
                throw Diagnostic(table, "003.verify.source_schema_changed");
        foreach (var (table, expected) in sqlFingerprints)
            if (await CampaignCalendarJournalStep.HashTableAsync(Connection, table, cancellationToken) != expected)
                throw Diagnostic(table, "003.verify.source_changed");
        foreach (var (name, expected) in mongoFingerprints)
            if (await CampaignCalendarJournalStep.HashMongoCollectionAsync(mongo, name, cancellationToken) != expected)
                throw Diagnostic(name, "003.verify.source_changed");
        var fileSnapshot = await ReadFileFingerprintsAsync(cancellationToken);
        if (sourceRootExists && !fileSnapshot.RootExists)
            throw Diagnostic("WorldContent:RootPath", "003.verify.source_root_changed");
        if (fileSnapshot.Files.Count != sourceFileFingerprints.Count ||
            sourceFileFingerprints.Any(pair => !fileSnapshot.Files.TryGetValue(pair.Key, out var value) ||
                                               !string.Equals(pair.Value, value, StringComparison.Ordinal)))
            throw Diagnostic("WorldContent:RootPath", "003.verify.source_files_changed");
        await ValidatePageTreeAsync(converted!, requireComplete: false, cancellationToken);
    }

    internal async Task ValidateTargetsAsync(
        bool resuming,
        bool requireComplete,
        CancellationToken cancellationToken)
    {
        RequireCaptured();
        var allTargetTablesExist = true;
        foreach (var table in TargetTables)
        {
            var exists = await TableExistsAsync(table, cancellationToken);
            allTargetTablesExist &= exists;
            if (!resuming && exists)
                throw Diagnostic(table, "003.targets.unowned_table");
            if (!exists)
            {
                if (requireComplete)
                    throw Diagnostic(table, "003.targets.table_missing");
                continue;
            }
        }
        var hasFiles = await ValidatePageTreeAsync(converted!, requireComplete, cancellationToken);
        if (!resuming && hasFiles)
            throw Diagnostic("WorldContent:RootPath/content", "003.targets.unowned_pages");
        var hasDocuments = await ValidateMongoTargetsAsync(resuming, requireComplete || hasFiles, cancellationToken);
        var sql = await ValidateSqlTargetsAsync(requireComplete || hasDocuments || hasFiles, cancellationToken);
        if (!requireComplete)
            ValidateResumeOrder(sql, hasDocuments, hasFiles, allTargetTablesExist);
    }

    private void ValidateResumeOrder(
        SqlTargetInventory target,
        bool hasDocuments,
        bool hasFiles,
        bool allTargetTablesExist)
    {
        var hasSqlRows = target.Templates.Count != 0 || target.Characters.Count != 0 ||
                         target.Creatures.Count != 0 || target.Formulas.Count != 0 ||
                         target.Views.Count != 0 || target.Assignments.Count != 0;
        if ((hasSqlRows || hasDocuments || hasFiles) && !allTargetTablesExist)
            throw Diagnostic("003 targets", "003.targets.data_before_full_structure");
        if (hasDocuments || hasFiles)
        {
            if (target.Templates.Count != campaigns.Count || target.Characters.Count != characters.Count ||
                target.Creatures.Count != creatures.Count || target.Formulas.Count != formulas.Count ||
                target.Views.Count != views.Count || target.Assignments.Count != assignments.Count)
                throw Diagnostic("003 targets", "003.targets.resume_order_violation");
        }
        else if (target.Assignments.Count != 0 &&
                 (target.Templates.Count != campaigns.Count || target.Characters.Count != characters.Count ||
                  target.Creatures.Count != creatures.Count || target.Formulas.Count != formulas.Count ||
                  target.Views.Count != views.Count))
            throw Diagnostic("CharacterAssignment", "003.targets.resume_order_violation");
    }

    private async Task<bool> HasTargetDataAsync(CancellationToken cancellationToken)
    {
        foreach (var table in TargetTables)
            if (await TableExistsAsync(table, cancellationToken) &&
                Convert.ToInt64(await CampaignMigrationSql.ScalarAsync(Connection,
                    $"SELECT COUNT(*) FROM `{table}`", cancellationToken),
                    System.Globalization.CultureInfo.InvariantCulture) != 0)
                return true;
        foreach (var collectionName in TargetCollections)
            if (await mongo.GetCollection<BsonDocument>(collectionName)
                    .Find(FilterDefinition<BsonDocument>.Empty).Limit(1).AnyAsync(cancellationToken))
                return true;
        return EnumerateTargetFiles(cancellationToken).Any();
    }

    internal async Task CopyAsync(string mode, CancellationToken cancellationToken)
    {
        if (!string.Equals(mode, "upgrade", StringComparison.Ordinal))
            throw Diagnostic(Id, "003.copy.unsupported_mode");
        RequireCaptured();
        await ValidateSourceAsync(cancellationToken);
        var existingSql = await ValidateSqlTargetsAsync(requireComplete: false, cancellationToken);
        await CopySqlAsync(existingSql, cancellationToken);
        await CopyMongoAsync(cancellationToken);
        await CopyPagesAsync(cancellationToken);
        await ValidateTargetsAsync(resuming: true, requireComplete: true, cancellationToken);
    }

    private sealed record SqlTargetInventory(
        HashSet<int> Templates,
        HashSet<Guid> Characters,
        HashSet<Guid> Creatures,
        HashSet<Guid> Formulas,
        HashSet<Guid> Views,
        HashSet<(int CampaignId, Guid CharacterId, int UserId)> Assignments);

    private async Task<SqlTargetInventory> ValidateSqlTargetsAsync(bool requireComplete, CancellationToken cancellationToken)
    {
        var targetCampaignTemplates = new HashSet<int>();
        if (await TableExistsAsync("CampaignTemplate", cancellationToken))
        {
            var rows = await CampaignMigrationSql.ReadAsync(Connection,
                "SELECT `CampaignId`, `Name`, `Description` FROM `CampaignTemplate`",
                reader => (CampaignId: reader.GetInt32(0), Name: reader.GetString(1), Description: reader.GetString(2)),
                cancellationToken);
            foreach (var row in rows)
            {
                if (!templateNames.TryGetValue(row.CampaignId, out var name) ||
                    !string.Equals(name, row.Name, StringComparison.Ordinal) ||
                    !string.Equals(converted!.TemplateDescriptions[row.CampaignId], row.Description, StringComparison.Ordinal) ||
                    !targetCampaignTemplates.Add(row.CampaignId))
                    throw Diagnostic("CampaignTemplate", $"003.targets.row_mismatch.campaign={row.CampaignId}");
            }
            if (requireComplete && targetCampaignTemplates.Count != campaigns.Count)
                throw Diagnostic("CampaignTemplate", "003.targets.row_missing");
        }

        var characterRows = await ValidateOwnerTableAsync(
            "Character", "SELECT `Id`, `CampaignId`, `Name`, `Description`, `Importance` FROM `Character`",
            reader => new TargetCharacter(reader.GetGuid(0), reader.GetInt32(1), reader.GetString(2),
                reader.GetString(3), reader.GetInt32(4)),
            characters, requireComplete,
            (expected, actual) => expected.CampaignId == actual.CampaignId &&
                                  string.Equals(expected.Name, actual.Name, StringComparison.Ordinal) &&
                                  string.Equals(converted!.CharacterDescriptions[new CharactersAndGameSystemConversion.Owner(expected.CampaignId, expected.Id)],
                                      actual.Description, StringComparison.Ordinal) &&
                                  expected.Importance == actual.Importance,
            cancellationToken);
        var creatureRows = await ValidateOwnerTableAsync(
            "BestiaryCreature", "SELECT `Id`, `CampaignId`, `Name`, `Description` FROM `BestiaryCreature`",
            reader => new TargetCreature(reader.GetGuid(0), reader.GetInt32(1), reader.GetString(2), reader.GetString(3)),
            creatures, requireComplete,
            (expected, actual) => expected.CampaignId == actual.CampaignId &&
                                  string.Equals(expected.Name, actual.Name, StringComparison.Ordinal) &&
                                  string.Equals(converted!.CreatureDescriptions[new CharactersAndGameSystemConversion.Owner(expected.CampaignId, expected.Id)],
                                      actual.Description, StringComparison.Ordinal),
            cancellationToken);
        var formulaRows = await ValidateOwnerTableAsync(
            "Formula", "SELECT `Id`, `CampaignId`, `Name` FROM `Formula`",
            reader => new TargetNamed(reader.GetGuid(0), reader.GetInt32(1), reader.GetString(2)),
            formulas, requireComplete,
            (expected, actual) => expected.CampaignId == actual.CampaignId &&
                                  string.Equals(expected.Name, actual.Name, StringComparison.Ordinal),
            cancellationToken);
        var viewRows = await ValidateOwnerTableAsync(
            "View", "SELECT `Id`, `CampaignId`, `Name` FROM `View`",
            reader => new TargetNamed(reader.GetGuid(0), reader.GetInt32(1), reader.GetString(2)),
            views, requireComplete,
            (expected, actual) => expected.CampaignId == actual.CampaignId &&
                                  string.Equals(expected.Name, actual.Name, StringComparison.Ordinal),
            cancellationToken);
        var assignmentRows = await ValidateAssignmentsAsync(requireComplete, cancellationToken);
        return new SqlTargetInventory(targetCampaignTemplates, characterRows, creatureRows,
            formulaRows, viewRows, assignmentRows);
    }

    private sealed record TargetCharacter(Guid Id, int CampaignId, string Name, string Description, int Importance);
    private sealed record TargetCreature(Guid Id, int CampaignId, string Name, string Description);
    private sealed record TargetNamed(Guid Id, int CampaignId, string Name);

    private async Task<HashSet<Guid>> ValidateOwnerTableAsync<TSource, TTarget>(
        string table,
        string query,
        Func<System.Data.Common.DbDataReader, TTarget> read,
        IReadOnlyDictionary<Guid, TSource> source,
        bool requireComplete,
        Func<TSource, TTarget, bool> matches,
        CancellationToken cancellationToken)
        where TSource : notnull
        where TTarget : notnull
    {
        if (!await TableExistsAsync(table, cancellationToken))
            return [];
        var rows = await CampaignMigrationSql.ReadAsync(Connection, query, read, cancellationToken);
        var seen = new HashSet<Guid>();
        foreach (var row in rows)
        {
            var id = row switch
            {
                TargetCharacter value => value.Id,
                TargetCreature value => value.Id,
                TargetNamed value => value.Id,
                _ => Guid.Empty
            };
            if (id == Guid.Empty || !source.TryGetValue(id, out var expected) ||
                !seen.Add(id) || !matches(expected, row))
                throw Diagnostic(table, $"003.targets.row_mismatch.owner={id:D}");
        }
        if (requireComplete && seen.Count != source.Count)
        {
            var missingId = source.Keys.First(id => !seen.Contains(id));
            throw Diagnostic(table, $"003.targets.row_missing.owner={missingId:D}");
        }
        return seen;
    }

    private async Task<HashSet<(int CampaignId, Guid CharacterId, int UserId)>> ValidateAssignmentsAsync(
        bool requireComplete,
        CancellationToken cancellationToken)
    {
        if (!await TableExistsAsync("CharacterAssignment", cancellationToken))
            return [];
        var rows = await CampaignMigrationSql.ReadAsync(Connection,
            "SELECT `CampaignId`, `CharacterId`, `UserId`, `CanWrite` FROM `CharacterAssignment`",
            reader => new AssignmentSource(reader.GetInt32(0), reader.GetGuid(1), reader.GetInt32(2), reader.GetBoolean(3)),
            cancellationToken);
        var actual = new HashSet<(int CampaignId, Guid CharacterId, int UserId)>();
        foreach (var row in rows)
            if (!assignments.TryGetValue((row.CampaignId, row.CharacterId, row.UserId), out var canWrite) ||
                canWrite != row.CanWrite || !actual.Add((row.CampaignId, row.CharacterId, row.UserId)))
                throw Diagnostic("CharacterAssignment", $"003.targets.row_mismatch.campaign={row.CampaignId}.owner={row.CharacterId:D}");
        if (requireComplete && actual.Count != assignments.Count)
        {
            var missing = assignments.Keys.First(key => !actual.Contains(key));
            throw Diagnostic("CharacterAssignment", $"003.targets.row_missing.campaign={missing.CampaignId}.owner={missing.CharacterId:D}");
        }
        return actual;
    }

    private async Task CopySqlAsync(SqlTargetInventory existing, CancellationToken cancellationToken)
    {
        await CopyTemplateRowsAsync(existing.Templates, cancellationToken);
        await CopyCharactersAsync(existing.Characters, cancellationToken);
        await CopyCreaturesAsync(existing.Creatures, cancellationToken);
        await CopyNamedAsync("Formula", formulas.Values, existing.Formulas, cancellationToken);
        await CopyNamedAsync("View", views.Values, existing.Views, cancellationToken);
        await CopyAssignmentsAsync(existing.Assignments, cancellationToken);
    }

    private async Task CopyTemplateRowsAsync(HashSet<int> existing, CancellationToken cancellationToken)
    {
        foreach (var pair in campaigns)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (existing.Contains(pair.Key))
                continue;
            await CampaignMigrationSql.ExecuteAsync(Connection,
                "INSERT INTO `CampaignTemplate` (`CampaignId`, `Name`, `Description`) VALUES (@id, @name, @description)",
                cancellationToken,
                new CampaignSqlParameter("@id", pair.Key, DbType.Int32),
                new CampaignSqlParameter("@name", templateNames[pair.Key], DbType.String),
                new CampaignSqlParameter("@description", converted!.TemplateDescriptions[pair.Key], DbType.String));
        }
    }

    private async Task CopyCharactersAsync(HashSet<Guid> existing, CancellationToken cancellationToken)
    {
        foreach (var item in characters.Values)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (existing.Contains(item.Id))
                continue;
            await CampaignMigrationSql.ExecuteAsync(Connection,
                "INSERT INTO `Character` (`Id`, `CampaignId`, `Name`, `Description`, `Importance`) VALUES (@id, @campaignId, @name, @description, @importance)",
                cancellationToken,
                new CampaignSqlParameter("@id", item.Id, DbType.Guid),
                new CampaignSqlParameter("@campaignId", item.CampaignId, DbType.Int32),
                new CampaignSqlParameter("@name", item.Name, DbType.String),
                new CampaignSqlParameter("@description", converted!.CharacterDescriptions[new CharactersAndGameSystemConversion.Owner(item.CampaignId, item.Id)], DbType.String),
                new CampaignSqlParameter("@importance", item.Importance, DbType.Int32));
        }
    }

    private async Task CopyCreaturesAsync(HashSet<Guid> existing, CancellationToken cancellationToken)
    {
        foreach (var item in creatures.Values)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (existing.Contains(item.Id))
                continue;
            await CampaignMigrationSql.ExecuteAsync(Connection,
                "INSERT INTO `BestiaryCreature` (`Id`, `CampaignId`, `Name`, `Description`) VALUES (@id, @campaignId, @name, @description)",
                cancellationToken,
                new CampaignSqlParameter("@id", item.Id, DbType.Guid),
                new CampaignSqlParameter("@campaignId", item.CampaignId, DbType.Int32),
                new CampaignSqlParameter("@name", item.Name, DbType.String),
                new CampaignSqlParameter("@description", converted!.CreatureDescriptions[new CharactersAndGameSystemConversion.Owner(item.CampaignId, item.Id)], DbType.String));
        }
    }

    private async Task CopyNamedAsync(
        string table,
        IEnumerable<NamedSource> records,
        HashSet<Guid> existing,
        CancellationToken cancellationToken)
    {
        foreach (var item in records)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (existing.Contains(item.Id))
                continue;
            await CampaignMigrationSql.ExecuteAsync(Connection,
                $"INSERT INTO `{table}` (`Id`, `CampaignId`, `Name`) VALUES (@id, @campaignId, @name)",
                cancellationToken,
                new CampaignSqlParameter("@id", item.Id, DbType.Guid),
                new CampaignSqlParameter("@campaignId", item.CampaignId, DbType.Int32),
                new CampaignSqlParameter("@name", item.Name, DbType.String));
        }
    }

    private async Task CopyAssignmentsAsync(
        HashSet<(int CampaignId, Guid CharacterId, int UserId)> existing,
        CancellationToken cancellationToken)
    {
        foreach (var (key, canWrite) in assignments)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (existing.Contains(key))
                continue;
            await CampaignMigrationSql.ExecuteAsync(Connection,
                "INSERT INTO `CharacterAssignment` (`CampaignId`, `CharacterId`, `UserId`, `CanWrite`) VALUES (@campaignId, @characterId, @userId, @canWrite)",
                cancellationToken,
                new CampaignSqlParameter("@campaignId", key.CampaignId, DbType.Int32),
                new CampaignSqlParameter("@characterId", key.CharacterId, DbType.Guid),
                new CampaignSqlParameter("@userId", key.UserId, DbType.Int32),
                new CampaignSqlParameter("@canWrite", canWrite, DbType.Boolean));
        }
    }

    private async Task CopyMongoAsync(CancellationToken cancellationToken)
    {
        var output = converted!;
        foreach (var targetCollection in TargetCollections)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var expected = output.Documents.Where(x => x.Collection == targetCollection).ToArray();
            var collection = mongo.GetCollection<BsonDocument>(targetCollection);
            foreach (var item in expected)
            {
                var existing = await collection.Find(Builders<BsonDocument>.Filter.Eq("_id", item.Id))
                    .FirstOrDefaultAsync(cancellationToken);
                if (existing is null)
                    await collection.InsertOneAsync(item.Value, cancellationToken: cancellationToken);
                else if (!existing.ToBson().AsSpan().SequenceEqual(item.Value.ToBson()))
                    throw Diagnostic(targetCollection, TargetOwnerDiagnostic(targetCollection, item.Id, "003.copy.document_conflict"));
            }
        }
        await ValidateMongoTargetsAsync(resuming: true, requireComplete: true, cancellationToken);
    }

    private async Task<bool> ValidateMongoTargetsAsync(bool resuming, bool requireComplete, CancellationToken cancellationToken)
    {
        var hasDocuments = false;
        foreach (var targetCollection in TargetCollections)
        {
            var collection = mongo.GetCollection<BsonDocument>(targetCollection);
            var expected = targetCollection == "characterSettings"
                ? Array.Empty<CharactersAndGameSystemConversion.Document>()
                : converted!.Documents.Where(x => x.Collection == targetCollection).ToArray();
            var found = new Dictionary<BsonValue, BsonDocument>();
            using var cursor = await collection.Find(FilterDefinition<BsonDocument>.Empty).ToCursorAsync(cancellationToken);
            while (await cursor.MoveNextAsync(cancellationToken))
            foreach (var document in cursor.Current)
            {
                if (!document.TryGetValue("_id", out var id) || !found.TryAdd(id, document))
                    throw Diagnostic(targetCollection, "003.targets.invalid_or_duplicate_document");
                hasDocuments = true;
            }
            if (!resuming && found.Count != 0)
                throw Diagnostic(targetCollection, "003.targets.unowned_documents");
            foreach (var item in expected)
                if (found.TryGetValue(item.Id, out var actual))
                {
                    if (!actual.ToBson().AsSpan().SequenceEqual(item.Value.ToBson()))
                        throw Diagnostic(targetCollection, TargetOwnerDiagnostic(targetCollection, item.Id, "003.targets.document_mismatch"));
                }
                else if (requireComplete)
                    throw Diagnostic(targetCollection, TargetOwnerDiagnostic(targetCollection, item.Id, "003.targets.document_missing"));
            var expectedIds = expected.Select(item => item.Id).ToHashSet();
            if (found.Keys.Any(id => !expectedIds.Contains(id)))
                throw Diagnostic(targetCollection, "003.targets.extra_document");
        }
        return hasDocuments;
    }

    private string TargetOwnerDiagnostic(string collection, BsonValue id, string category)
    {
        foreach (var (key, envelope) in sourceDocuments)
        {
            if (!string.Equals(OutputCollections[key.Collection], collection, StringComparison.Ordinal))
                continue;
            var expectedId = key.Collection switch
            {
                CharactersAndGameSystemConversion.TemplateSource or
                    CharactersAndGameSystemConversion.PresentationSource => (BsonValue)new BsonInt32(key.CampaignId),
                CharactersAndGameSystemConversion.SkillSource or
                    CharactersAndGameSystemConversion.CharacterSkillSource => envelope["_id"],
                _ => new BsonString(key.OwnerId.ToString("D"))
            };
            if (expectedId.Equals(id))
                return $"{category}.campaign={key.CampaignId}.owner={key.OwnerId:D}";
        }
        return $"{category}.id={id}";
    }

    private async Task CopyPagesAsync(CancellationToken cancellationToken)
    {
        foreach (var (page, bytes) in converted!.Pages)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var target = files.DocumentPath(page);
            var temporary = target + ".003-migration.tmp";
            EnsureSafePath(target, mayBeMissing: true);
            if (TryGetRegularFile(target))
            {
                if (!await FileMatchesAsync(target, bytes, cancellationToken))
                    throw PageDiagnostic(page, "003.copy.page_conflict");
                if (TryGetRegularFile(temporary))
                {
                    EnsureSafePath(temporary, mayBeMissing: false);
                    if (!await IsPrefixAsync(temporary, bytes, cancellationToken))
                        throw PageDiagnostic(page, "003.copy.staging_conflict");
                    File.Delete(temporary);
                }
                continue;
            }
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            EnsureSafePath(target, mayBeMissing: true);
            if (TryGetRegularFile(temporary))
            {
                EnsureSafePath(temporary, mayBeMissing: false);
                if (!await IsPrefixAsync(temporary, bytes, cancellationToken))
                    throw PageDiagnostic(page, "003.copy.staging_conflict");
                var prefixLength = new FileInfo(temporary).Length;
                await using var append = new FileStream(temporary, FileMode.Append, FileAccess.Write, FileShare.None, 81920, true);
                await append.WriteAsync(bytes.AsMemory(checked((int)prefixLength)), cancellationToken);
                await append.FlushAsync(cancellationToken);
            }
            else
            {
                await using var output = new FileStream(
                    temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, true);
                await output.WriteAsync(bytes, cancellationToken);
                await output.FlushAsync(cancellationToken);
            }
            if (!await FileMatchesAsync(temporary, bytes, cancellationToken))
                throw PageDiagnostic(page, "003.copy.staged_page_mismatch");
            try
            {
                File.Move(temporary, target, false);
            }
            catch (IOException) when (TryGetRegularFile(target))
            {
                if (!await FileMatchesAsync(target, bytes, cancellationToken))
                    throw PageDiagnostic(page, "003.copy.page_conflict");
                File.Delete(temporary);
            }
        }
    }

    private async Task<bool> ValidatePageTreeAsync(
        CharactersAndGameSystemConversion.Output output,
        bool requireComplete,
        CancellationToken cancellationToken)
    {
        var expectedPages = output.Pages.ToDictionary(
            page => files.DocumentPath(page.Key), page => (Page: page.Key, Bytes: page.Value), StringComparer.Ordinal);
        var expected = expectedPages.Keys.ToHashSet(StringComparer.Ordinal);
        var expectedStaging = expected.Select(path => path + ".003-migration.tmp").ToHashSet(StringComparer.Ordinal);
        var hasFiles = false;
        foreach (var path in EnumerateTargetFiles(cancellationToken))
        {
            cancellationToken.ThrowIfCancellationRequested();
            hasFiles = true;
            if (!expected.Contains(path) && !expectedStaging.Contains(path))
                throw Diagnostic("WorldContent:RootPath/content", "003.targets.extra_page");
            if (path.EndsWith(".003-migration.tmp", StringComparison.Ordinal))
            {
                if (requireComplete)
                    throw Diagnostic("WorldContent:RootPath/content", "003.targets.staging_remains");
                EnsureSafePath(path, mayBeMissing: false);
                var target = path[..^".003-migration.tmp".Length];
                if (!await IsPrefixAsync(path, expectedPages[target].Bytes, cancellationToken))
                    throw PageDiagnostic(expectedPages[target].Page, "003.targets.staging_mismatch");
            }
        }
        foreach (var (page, bytes) in output.Pages)
        {
            if (bytes.Length == 0)
                throw PageDiagnostic(page, "003.targets.empty_page");
            var path = files.DocumentPath(page);
            if (!TryGetRegularFile(path))
            {
                if (requireComplete)
                    throw PageDiagnostic(page, "003.targets.page_missing");
                continue;
            }
            EnsureSafePath(path, mayBeMissing: false);
            if (!await FileMatchesAsync(path, bytes, cancellationToken))
                throw PageDiagnostic(page, "003.targets.page_mismatch");
        }
        return hasFiles;
    }

    private IEnumerable<string> EnumerateTargetFiles(CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (!TryGetDirectory(files.LiveRoot))
            yield break;
        EnsureNoLinks(files.LiveRoot);
        foreach (var campaignDirectory in Directory.EnumerateDirectories(files.LiveRoot))
        {
            cancellationToken.ThrowIfCancellationRequested();
            EnsureNoLinks(campaignDirectory);
            foreach (var ownerPath in new[] { "characters", "creatures" })
            {
                cancellationToken.ThrowIfCancellationRequested();
                var directory = Path.Combine(campaignDirectory, ownerPath);
                if (!TryGetDirectory(directory))
                    continue;
                EnsureNoLinks(directory);
                foreach (var path in EnumerateOwnerFiles(directory, cancellationToken))
                    yield return path;
            }
        }
    }

    private static async Task<bool> FileMatchesAsync(string path, byte[] expected, CancellationToken cancellationToken)
    {
        try
        {
            var actual = await File.ReadAllBytesAsync(path, cancellationToken);
            return actual.AsSpan().SequenceEqual(expected);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            throw Diagnostic("WorldContent:RootPath/content", "003.files.unreadable");
        }
    }

    private static async Task<bool> IsPrefixAsync(string path, byte[] expected, CancellationToken cancellationToken)
    {
        try
        {
            var length = new FileInfo(path).Length;
            if (length > expected.Length)
                return false;
            var actual = await File.ReadAllBytesAsync(path, cancellationToken);
            return actual.AsSpan().SequenceEqual(expected.AsSpan(0, actual.Length));
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            throw Diagnostic("WorldContent:RootPath/content", "003.files.unreadable");
        }
    }

    private static void EnsureSafePath(string path, bool mayBeMissing)
    {
        var full = Path.GetFullPath(path);
        var current = Path.GetDirectoryName(full)!;
        var root = Path.GetPathRoot(full)!;
        while (current.Length >= root.Length)
        {
            try
            {
                var attributes = File.GetAttributes(current);
                if ((attributes & FileAttributes.ReparsePoint) != 0 || (attributes & FileAttributes.Directory) == 0)
                    throw Diagnostic("WorldContent:RootPath/content", "003.files.unsafe_path");
            }
            catch (FileNotFoundException) when (mayBeMissing)
            {
            }
            catch (DirectoryNotFoundException) when (mayBeMissing)
            {
            }
            catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or System.Security.SecurityException)
            {
                throw Diagnostic("WorldContent:RootPath/content", "003.files.inaccessible");
            }
            if (string.Equals(current, root, StringComparison.Ordinal))
                break;
            current = Path.GetDirectoryName(current)!;
        }
        _ = TryGetRegularFile(full);
    }

    private static bool TryGetRegularFile(string path)
    {
        try
        {
            var attributes = File.GetAttributes(path);
            if ((attributes & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0)
                throw Diagnostic("WorldContent:RootPath/content", "003.files.unsafe_path");
            return true;
        }
        catch (FileNotFoundException)
        {
            return false;
        }
        catch (DirectoryNotFoundException)
        {
            return false;
        }
        catch (UnauthorizedAccessException)
        {
            throw Diagnostic("WorldContent:RootPath/content", "003.files.inaccessible");
        }
        catch (IOException)
        {
            throw Diagnostic("WorldContent:RootPath/content", "003.files.inaccessible");
        }
        catch (System.Security.SecurityException)
        {
            throw Diagnostic("WorldContent:RootPath/content", "003.files.inaccessible");
        }
    }

    private static bool TryGetDirectory(string path)
    {
        try
        {
            var attributes = File.GetAttributes(path);
            if ((attributes & FileAttributes.ReparsePoint) != 0 ||
                (attributes & FileAttributes.Directory) == 0)
                throw Diagnostic("WorldContent:RootPath/content", "003.files.unsafe_path");
            return true;
        }
        catch (FileNotFoundException)
        {
            return false;
        }
        catch (DirectoryNotFoundException)
        {
            return false;
        }
        catch (UnauthorizedAccessException)
        {
            throw Diagnostic("WorldContent:RootPath/content", "003.files.inaccessible");
        }
        catch (IOException)
        {
            throw Diagnostic("WorldContent:RootPath/content", "003.files.inaccessible");
        }
        catch (System.Security.SecurityException)
        {
            throw Diagnostic("WorldContent:RootPath/content", "003.files.inaccessible");
        }
    }

    private static void EnsureNoLinks(string directory)
    {
        var attributes = ReadFileAttributes(directory);
        if ((attributes & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != FileAttributes.Directory)
            throw Diagnostic("WorldContent:RootPath/content", "003.files.unsafe_path");
    }

    private static CampaignMigrationDiagnosticException PageDiagnostic(MarkdownPage page, string category) =>
        Diagnostic("WorldContent:RootPath/content",
            $"{category}.campaign={page.CampaignId}.owner={page.OwnerId:D}");

    private static IEnumerable<string> EnumerateOwnerFiles(string directory, CancellationToken cancellationToken)
    {
        foreach (var entry in Directory.EnumerateFileSystemEntries(directory))
        {
            cancellationToken.ThrowIfCancellationRequested();
            var attributes = ReadFileAttributes(entry);
            if ((attributes & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0)
                throw Diagnostic("WorldContent:RootPath/content", "003.files.unsafe_path");
            yield return entry;
        }
    }

    private async Task<bool> TableExistsAsync(string table, CancellationToken cancellationToken) =>
        Convert.ToInt32(await CampaignMigrationSql.ScalarAsync(Connection,
            "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = @table",
            cancellationToken, new CampaignSqlParameter("@table", table, DbType.String)),
            System.Globalization.CultureInfo.InvariantCulture) == 1;

    private void RequireCaptured()
    {
        if (!captured || converted is null)
            throw Diagnostic(Id, "003.inventory.not_captured");
    }
}
