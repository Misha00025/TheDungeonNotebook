using System.Data;
using System.Data.Common;
using System.Text.Json;
using MongoDB.Bson;
using MongoDB.Driver;
using Tdn.Campaigns.Calendars;
using Tdn.Campaigns.Calendars.V1;
using Tdn.Campaigns.Journal;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed partial class CampaignCalendarJournalStep
{
    private static readonly JsonSerializerOptions CalendarJsonOptions = new(JsonSerializerDefaults.Web);
    private const string JournalAuthorIdSql = """
        CASE WHEN s.`AuthorType` = 0 AND NOT EXISTS (
            SELECT 1 FROM `CampaignMembers` AS m
            WHERE m.`CampaignId` = s.`CampaignId` AND m.`UserId` = s.`AuthorId` AND m.`IsAdmin` = 1
        ) THEN s.`AuthorId` ELSE NULL END
        """;
    private long? sourceNextCampaignId;

    internal async Task CaptureSourceNextCampaignIdAsync(CancellationToken cancellationToken) =>
        sourceNextCampaignId = await ReadAutoIncrementAsync("Campaigns", cancellationToken);

    internal async partial Task CopyAsync(string mode, CancellationToken cancellationToken)
    {
        var upgrade = RequireMode(mode);
        await ValidateCopyAsync(mode, requireComplete: false, cancellationToken);
        if (!upgrade)
            return;

        var sourceNextId = sourceNextCampaignId ?? await ReadAutoIncrementAsync("Campaigns", cancellationToken);

        await CampaignMigrationSql.ExecuteAsync(
            connection,
            """
            INSERT INTO `Campaign` (`Id`, `Name`)
            SELECT s.`Id`, s.`Name`
            FROM `Campaigns` AS s
            WHERE NOT EXISTS (SELECT 1 FROM `Campaign` AS t WHERE t.`Id` = s.`Id`)
            """,
            cancellationToken);
        await RestoreCampaignNextIdAsync(sourceNextId, cancellationToken);
        await CampaignMigrationSql.ExecuteAsync(
            connection,
            """
            INSERT INTO `CampaignMember` (`CampaignId`, `UserId`, `IsAdmin`)
            SELECT s.`CampaignId`, s.`UserId`, s.`IsAdmin`
            FROM `CampaignMembers` AS s
            WHERE NOT EXISTS (
                SELECT 1 FROM `CampaignMember` AS t
                WHERE t.`CampaignId` = s.`CampaignId` AND t.`UserId` = s.`UserId`)
            """,
            cancellationToken);
        await CopyCalendarsAsync(cancellationToken);
        await CampaignMigrationSql.ExecuteAsync(
            connection,
            $"""
            INSERT INTO `JournalRecord`
                (`Id`, `CampaignId`, `AuthorId`, `Kind`, `Title`, `Closed`,
                 `DeadlineYear`, `DeadlineMonth`, `DeadlineDay`, `HistoricalDeadline`)
            SELECT s.`Id`, s.`CampaignId`, {JournalAuthorIdSql}, s.`Kind`, s.`Title`, s.`Closed`,
                   s.`DeadlineYear`, s.`DeadlineMonth`, s.`DeadlineDay`, s.`HistoricalDeadline`
            FROM `JournalRecords` AS s
            WHERE NOT EXISTS (SELECT 1 FROM `JournalRecord` AS t WHERE t.`Id` = s.`Id`)
            """,
            cancellationToken);
        await CopyJournalDescriptionsAsync(cancellationToken);
        await CampaignMigrationSql.ExecuteAsync(
            connection,
            """
            INSERT INTO `JournalParticipant`
                (`CampaignId`, `RecordId`, `Side`, `Position`, `CharacterId`, `Name`)
            SELECT s.`CampaignId`, s.`RecordId`, s.`Side`, s.`Position`, s.`CharacterId`, s.`Name`
            FROM `JournalParticipants` AS s
            WHERE NOT EXISTS (
                SELECT 1 FROM `JournalParticipant` AS t
                WHERE t.`CampaignId` = s.`CampaignId` AND t.`RecordId` = s.`RecordId`
                  AND t.`Side` = s.`Side` AND t.`Position` = s.`Position`)
            """,
            cancellationToken);

        await ValidateCopyAsync(mode, requireComplete: true, cancellationToken);
    }

    internal async Task ValidateCopyAsync(
        string mode,
        bool requireComplete,
        CancellationToken cancellationToken)
    {
        var upgrade = RequireMode(mode);
        if (!upgrade)
        {
            foreach (var table in new[]
                     {
                         "Campaign", "CampaignMember", "JournalRecord", "JournalParticipant",
                         "CampaignTemplates", "CharacterMetadata", "CharacterAssignments",
                         "BestiaryCreatures", "FormulaMetadata", "ViewMetadata", "ItemDefinitions",
                         "SkillDefinitions", "CharacterItems", "CharacterSkills", "BestiaryItemChoices",
                         "BestiarySkillChoices", "WorldMaterials"
                     })
                if (await TableExistsAsync(table, cancellationToken))
                    await RequireNoRowsAsync(table, cancellationToken);
            foreach (var table in new[] { "Campaigns", "CampaignMembers", "CampaignCalendars", "JournalRecords", "JournalParticipants" })
                if (await TableExistsAsync(table, cancellationToken))
                    await RequireNoRowsAsync(table, cancellationToken);
            await ValidateMongoCopyAsync(upgrade: false, requireComplete: true, cancellationToken);
            return;
        }

        foreach (var table in new[] { "Campaign", "CampaignMember", "JournalRecord", "JournalParticipant" })
            if (requireComplete && !await TableExistsAsync(table, cancellationToken))
                throw CopyMismatch($"{table} table", "missing");

        if (await TableExistsAsync("Campaign", cancellationToken))
            await RequireNoMismatchAsync(
                """
                SELECT t.`Id` FROM `Campaign` AS t
                WHERE NOT EXISTS (
                    SELECT 1 FROM `Campaigns` AS s
                    WHERE s.`Id` = t.`Id` AND BINARY s.`Name` <=> BINARY t.`Name`)
                """,
                cancellationToken,
                "Campaign target value mismatch");
        if (await TableExistsAsync("CampaignMember", cancellationToken))
            await RequireNoMismatchAsync(
                """
                SELECT t.`CampaignId`, t.`UserId` FROM `CampaignMember` AS t
                WHERE NOT EXISTS (
                    SELECT 1 FROM `CampaignMembers` AS s
                    WHERE s.`CampaignId` = t.`CampaignId` AND s.`UserId` = t.`UserId`
                      AND s.`IsAdmin` = t.`IsAdmin`)
                """,
                cancellationToken,
                "CampaignMember target value mismatch");
        if (await TableExistsAsync("JournalRecord", cancellationToken))
            await RequireNoMismatchAsync(
                $"""
                SELECT t.`Id` FROM `JournalRecord` AS t
                WHERE NOT EXISTS (
                    SELECT 1 FROM `JournalRecords` AS s
                    WHERE s.`Id` = t.`Id` AND s.`CampaignId` = t.`CampaignId`
                      AND t.`AuthorId` <=> ({JournalAuthorIdSql})
                      AND s.`Kind` = t.`Kind` AND BINARY s.`Title` <=> BINARY t.`Title`
                      AND s.`Closed` = t.`Closed` AND s.`DeadlineYear` <=> t.`DeadlineYear`
                      AND s.`DeadlineMonth` <=> t.`DeadlineMonth` AND s.`DeadlineDay` <=> t.`DeadlineDay`
                      AND BINARY s.`HistoricalDeadline` <=> BINARY t.`HistoricalDeadline`)
                """,
                cancellationToken,
                "JournalRecord target value mismatch");
        if (await TableExistsAsync("JournalParticipant", cancellationToken))
            await RequireNoMismatchAsync(
                """
                SELECT t.`CampaignId`, t.`RecordId`, t.`Side`, t.`Position` FROM `JournalParticipant` AS t
                WHERE NOT EXISTS (
                    SELECT 1 FROM `JournalParticipants` AS s
                    WHERE s.`CampaignId` = t.`CampaignId` AND s.`RecordId` = t.`RecordId`
                      AND s.`Side` = t.`Side` AND s.`Position` = t.`Position`
                      AND s.`CharacterId` <=> t.`CharacterId` AND BINARY s.`Name` <=> BINARY t.`Name`)
                """,
                cancellationToken,
                "JournalParticipant target value mismatch");

        if (requireComplete)
        {
            await RequireNoMismatchAsync(
                """
                SELECT s.`Id` FROM `Campaigns` AS s
                WHERE NOT EXISTS (SELECT 1 FROM `Campaign` AS t WHERE t.`Id` = s.`Id`)
                """,
                cancellationToken,
                "Campaign source row missing in target");
            await RequireNoMismatchAsync(
                """
                SELECT s.`CampaignId`, s.`UserId` FROM `CampaignMembers` AS s
                WHERE NOT EXISTS (
                    SELECT 1 FROM `CampaignMember` AS t
                    WHERE t.`CampaignId` = s.`CampaignId` AND t.`UserId` = s.`UserId`)
                """,
                cancellationToken,
                "CampaignMember source row missing in target");
            await RequireNoMismatchAsync(
                """
                SELECT s.`Id` FROM `JournalRecords` AS s
                WHERE NOT EXISTS (SELECT 1 FROM `JournalRecord` AS t WHERE t.`Id` = s.`Id`)
                """,
                cancellationToken,
                "JournalRecord source row missing in target");
            await RequireNoMismatchAsync(
                """
                SELECT s.`CampaignId`, s.`RecordId`, s.`Side`, s.`Position` FROM `JournalParticipants` AS s
                WHERE NOT EXISTS (
                    SELECT 1 FROM `JournalParticipant` AS t
                    WHERE t.`CampaignId` = s.`CampaignId` AND t.`RecordId` = s.`RecordId`
                      AND t.`Side` = s.`Side` AND t.`Position` = s.`Position`)
                """,
                cancellationToken,
                "JournalParticipant source row missing in target");
        }

        await ValidateMongoCopyAsync(upgrade: true, requireComplete, cancellationToken);
    }

    private async Task CopyCalendarsAsync(CancellationToken cancellationToken)
    {
        await StreamRowsAsync(
            """
            SELECT `CampaignId`, `RulesJson`, `CurrentYear`, `CurrentMonth`, `CurrentDay`
            FROM `CampaignCalendars`
            ORDER BY `CampaignId`
            """,
            async reader =>
            {
                var calendar = ReadCalendar(reader);
                var collection = mongo.GetCollection<BsonDocument>(CampaignMongoFormatV1.CalendarCollectionName);
                var id = calendar.CampaignId;
                var existing = await collection.Find(Builders<BsonDocument>.Filter.Eq("_id", id))
                    .FirstOrDefaultAsync(cancellationToken);
                if (existing is null)
                {
                    await collection.InsertOneAsync(
                        CampaignCalendarBsonCodecV1.Encode(id, calendar.Calendar),
                        cancellationToken: cancellationToken);
                    return;
                }
                RequireCalendarMatch(id, calendar.Calendar, existing);
            },
            cancellationToken);
    }

    private async Task ValidateCalendarsAsync(bool requireComplete, CancellationToken cancellationToken)
    {
        var collection = mongo.GetCollection<BsonDocument>(CampaignMongoFormatV1.CalendarCollectionName);
        await StreamRowsAsync(
            """
            SELECT `CampaignId`, `RulesJson`, `CurrentYear`, `CurrentMonth`, `CurrentDay`
            FROM `CampaignCalendars`
            ORDER BY `CampaignId`
            """,
            async reader =>
            {
                var source = ReadCalendar(reader);
                var target = await collection.Find(Builders<BsonDocument>.Filter.Eq("_id", source.CampaignId))
                    .FirstOrDefaultAsync(cancellationToken);
                if (target is null)
                {
                    if (requireComplete)
                        throw CopyMismatch($"{CampaignMongoFormatV1.CalendarCollectionName} campaignId={source.CampaignId}", "missing");
                    return;
                }
                RequireCalendarMatch(source.CampaignId, source.Calendar, target);
            },
            cancellationToken);

        using var cursor = await collection.Find(FilterDefinition<BsonDocument>.Empty)
            .ToCursorAsync(cancellationToken);
        while (await cursor.MoveNextAsync(cancellationToken))
        foreach (var document in cursor.Current)
        {
            if (!document.TryGetValue("_id", out var id) || !id.IsInt32)
                throw CopyMismatch($"{CampaignMongoFormatV1.CalendarCollectionName} _id", "malformed");
            var sourceExists = await CampaignMigrationSql.ScalarAsync(
                connection,
                "SELECT EXISTS(SELECT 1 FROM `CampaignCalendars` WHERE `CampaignId` = @id)",
                cancellationToken,
                new CampaignSqlParameter("@id", id.AsInt32, DbType.Int32));
            if (Convert.ToInt32(sourceExists, System.Globalization.CultureInfo.InvariantCulture) != 1)
                throw CopyMismatch($"{CampaignMongoFormatV1.CalendarCollectionName} campaignId={id.AsInt32}", "unexpected");
        }
    }

    private async Task CopyJournalDescriptionsAsync(CancellationToken cancellationToken)
    {
        var collection = mongo.GetCollection<BsonDocument>(CampaignMongoFormatV1.JournalCollectionName);
        await StreamRowsAsync(
            "SELECT `Id`, `Description` FROM `JournalRecords` WHERE OCTET_LENGTH(`Description`) > 0 ORDER BY `Id`",
            async reader =>
            {
                var id = reader.GetGuid(0);
                var description = reader.GetString(1);
                var key = CampaignMongoFormatV1.JournalDocumentId(id);
                var existing = await collection.Find(Builders<BsonDocument>.Filter.Eq("_id", key))
                    .FirstOrDefaultAsync(cancellationToken);
                if (existing is null)
                {
                    await collection.InsertOneAsync(
                        new BsonDocument { ["_id"] = key, ["description"] = description },
                        cancellationToken: cancellationToken);
                    return;
                }
                if (!existing.TryGetValue("description", out var actual) ||
                    !actual.IsString ||
                    existing.ElementCount != 2 ||
                    !string.Equals(actual.AsString, description, StringComparison.Ordinal))
                    throw CopyMismatch($"{CampaignMongoFormatV1.JournalCollectionName} recordId={id:D}", "description mismatch");
            },
            cancellationToken);
    }

    private async Task ValidateJournalDescriptionsAsync(bool requireComplete, CancellationToken cancellationToken)
    {
        var collection = mongo.GetCollection<BsonDocument>(CampaignMongoFormatV1.JournalCollectionName);
        await StreamRowsAsync(
            "SELECT `Id`, `Description` FROM `JournalRecords` WHERE OCTET_LENGTH(`Description`) > 0 ORDER BY `Id`",
            async reader =>
            {
                var id = reader.GetGuid(0);
                var description = reader.GetString(1);
                var document = await collection.Find(
                        Builders<BsonDocument>.Filter.Eq("_id", CampaignMongoFormatV1.JournalDocumentId(id)))
                    .FirstOrDefaultAsync(cancellationToken);
                if (document is null)
                {
                    if (requireComplete)
                        throw CopyMismatch($"{CampaignMongoFormatV1.JournalCollectionName} recordId={id:D}", "missing");
                    return;
                }
                if (!document.TryGetValue("description", out var actual) ||
                    !actual.IsString ||
                    document.ElementCount != 2 ||
                    !string.Equals(actual.AsString, description, StringComparison.Ordinal))
                    throw CopyMismatch($"{CampaignMongoFormatV1.JournalCollectionName} recordId={id:D}", "description mismatch");
            },
            cancellationToken);

        using var cursor = await collection.Find(FilterDefinition<BsonDocument>.Empty)
            .ToCursorAsync(cancellationToken);
        while (await cursor.MoveNextAsync(cancellationToken))
        foreach (var document in cursor.Current)
        {
            if (!document.TryGetValue("_id", out var id) || !id.IsString ||
                !Guid.TryParseExact(id.AsString, "D", out var recordId) ||
                !string.Equals(id.AsString, CampaignMongoFormatV1.JournalDocumentId(recordId), StringComparison.Ordinal) ||
                document.ElementCount != 2 || !document.TryGetValue("description", out var description) || !description.IsString)
                throw CopyMismatch($"{CampaignMongoFormatV1.JournalCollectionName} _id", "malformed");
            var sourceExists = await CampaignMigrationSql.ScalarAsync(
                connection,
                "SELECT EXISTS(SELECT 1 FROM `JournalRecords` WHERE `Id` = @id AND OCTET_LENGTH(`Description`) > 0)",
                cancellationToken,
                new CampaignSqlParameter("@id", recordId, DbType.Guid));
            if (Convert.ToInt32(sourceExists, System.Globalization.CultureInfo.InvariantCulture) != 1)
                throw CopyMismatch($"{CampaignMongoFormatV1.JournalCollectionName} recordId={recordId:D}", "unexpected");
        }
    }

    private async Task ValidateMongoCopyAsync(
        bool upgrade,
        bool requireComplete,
        CancellationToken cancellationToken)
    {
        if (!upgrade)
        {
            await RequireEmptyCollectionAsync(CampaignMongoFormatV1.CalendarCollectionName, cancellationToken);
            await RequireEmptyCollectionAsync(CampaignMongoFormatV1.JournalCollectionName, cancellationToken);
        }
        else
        {
            await ValidateCalendarsAsync(requireComplete, cancellationToken);
            await ValidateJournalDescriptionsAsync(requireComplete, cancellationToken);
        }
        await RequireEmptyCollectionAsync(CampaignMongoFormatV1.SettingsCollectionName, cancellationToken);
    }

    private async Task RequireEmptyCollectionAsync(string name, CancellationToken cancellationToken)
    {
        var exists = await mongo.GetCollection<BsonDocument>(name)
            .Find(FilterDefinition<BsonDocument>.Empty)
            .Limit(1)
            .AnyAsync(cancellationToken);
        if (exists)
            throw CopyMismatch(name, "unexpected");
    }

    private async Task RestoreCampaignNextIdAsync(long sourceNextId, CancellationToken cancellationToken)
    {
        var targetNextId = await ReadAutoIncrementAsync("Campaign", cancellationToken);
        var nextId = Math.Max(sourceNextId, targetNextId);
        await CampaignMigrationSql.ExecuteAsync(
            connection,
            $"ALTER TABLE `Campaign` AUTO_INCREMENT = {nextId.ToString(System.Globalization.CultureInfo.InvariantCulture)}",
            cancellationToken);
    }

    private async Task RequireNoRowsAsync(string table, CancellationToken cancellationToken)
    {
        var value = await CampaignMigrationSql.ScalarAsync(
            connection,
            $"SELECT EXISTS(SELECT 1 FROM `{table}`)",
            cancellationToken);
        if (Convert.ToInt32(value, System.Globalization.CultureInfo.InvariantCulture) != 0)
            throw CopyMismatch(table, "unexpected row");
    }

    private async Task RequireNoMismatchAsync(
        string sql,
        CancellationToken cancellationToken,
        string context)
    {
        var rows = await CampaignMigrationSql.ReadAsync(
            connection,
            $"{sql.TrimEnd().TrimEnd(';')} LIMIT 1",
            reader => string.Join(", ", Enumerable.Range(0, reader.FieldCount)
                .Select(index => $"{reader.GetName(index)}={FormatKeyValue(reader.GetValue(index))}")),
            cancellationToken);
        if (rows.Count != 0)
            throw new CampaignMigrationDiagnosticException($"{context}. Key: {rows[0]}.");
    }

    private async Task StreamRowsAsync(
        string sql,
        Func<DbDataReader, Task> visit,
        CancellationToken cancellationToken)
    {
        await using var command = connection.CreateCommand();
        command.CommandText = sql;
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
            await visit(reader);
    }

    private static (int CampaignId, CampaignCalendar Calendar) ReadCalendar(DbDataReader reader)
    {
        var campaignId = reader.GetInt32(0);
        var json = reader.GetString(1);
        CalendarRules rules;
        try
        {
            rules = JsonSerializer.Deserialize<CalendarRules>(json, CalendarJsonOptions)
                ?? throw CopyMismatch($"{CampaignMongoFormatV1.CalendarCollectionName} campaignId={campaignId}", "rules mismatch");
        }
        catch (JsonException)
        {
            throw CopyMismatch($"{CampaignMongoFormatV1.CalendarCollectionName} campaignId={campaignId}", "rules mismatch");
        }
        var calendar = new CampaignCalendar(
            rules,
            new GameDate(reader.GetInt32(2), reader.GetInt32(3), reader.GetInt32(4)));
        try
        {
            CalendarMath.ValidateRules(calendar.Rules);
            CalendarMath.ValidateAnchor(calendar.Rules);
            CalendarMath.ValidateDate(calendar.Rules, calendar.CurrentDate);
            _ = CalendarMath.Weekday(calendar.Rules, calendar.CurrentDate);
            _ = CalendarMath.Month(calendar.Rules, calendar.CurrentDate.Year, calendar.CurrentDate.Month);
        }
        catch (CalendarDomainException)
        {
            throw CopyMismatch($"{CampaignMongoFormatV1.CalendarCollectionName} campaignId={campaignId}", "date mismatch");
        }
        return (campaignId, calendar);
    }

    private static void RequireCalendarMatch(int campaignId, CampaignCalendar expected, BsonDocument document)
    {
        CampaignCalendar actual;
        try
        {
            actual = CampaignCalendarBsonCodecV1.Decode(campaignId, document);
        }
        catch (CampaignCalendarStoreException)
        {
            throw CopyMismatch($"{CampaignMongoFormatV1.CalendarCollectionName} campaignId={campaignId}", "malformed");
        }
        var expectedDocument = CampaignCalendarBsonCodecV1.Encode(campaignId, expected);
        if (!document.TryGetValue("rules", out var rules) ||
            !document.TryGetValue("currentDate", out var currentDate) ||
            document.ElementCount != 3 ||
            !rules.Equals(expectedDocument["rules"]) ||
            !currentDate.Equals(expectedDocument["currentDate"]))
            throw CopyMismatch($"{CampaignMongoFormatV1.CalendarCollectionName} campaignId={campaignId}", "rules/date mismatch");

        var expectedMonth = CalendarMath.Month(expected.Rules, expected.CurrentDate.Year, expected.CurrentDate.Month);
        var actualMonth = CalendarMath.Month(actual.Rules, actual.CurrentDate.Year, actual.CurrentDate.Month);
        if (CalendarMath.Weekday(expected.Rules, expected.CurrentDate) != CalendarMath.Weekday(actual.Rules, actual.CurrentDate) ||
            expectedMonth.Year != actualMonth.Year ||
            expectedMonth.Month != actualMonth.Month ||
            expectedMonth.DayCount != actualMonth.DayCount ||
            expectedMonth.FirstWeekday != actualMonth.FirstWeekday ||
            !expectedMonth.Months.SequenceEqual(actualMonth.Months, StringComparer.Ordinal) ||
            expectedMonth.Previous != actualMonth.Previous ||
            expectedMonth.Next != actualMonth.Next)
            throw CopyMismatch($"{CampaignMongoFormatV1.CalendarCollectionName} campaignId={campaignId}", "date mismatch");
    }

    private static CampaignMigrationDiagnosticException CopyMismatch(string context, string reason) =>
        new($"Campaign migration mismatch: {context}; {reason}.");

    private static string FormatKeyValue(object value) =>
        value switch
        {
            DBNull => "<null>",
            Guid guid => guid.ToString("D"),
            string text when Guid.TryParse(text, out var guid) => guid.ToString("D"),
            string => "<invalid>",
            byte number => number.ToString(System.Globalization.CultureInfo.InvariantCulture),
            sbyte number => number.ToString(System.Globalization.CultureInfo.InvariantCulture),
            short number => number.ToString(System.Globalization.CultureInfo.InvariantCulture),
            ushort number => number.ToString(System.Globalization.CultureInfo.InvariantCulture),
            int number => number.ToString(System.Globalization.CultureInfo.InvariantCulture),
            uint number => number.ToString(System.Globalization.CultureInfo.InvariantCulture),
            long number => number.ToString(System.Globalization.CultureInfo.InvariantCulture),
            ulong number => number.ToString(System.Globalization.CultureInfo.InvariantCulture),
            _ => "<unsupported>"
        };
}
