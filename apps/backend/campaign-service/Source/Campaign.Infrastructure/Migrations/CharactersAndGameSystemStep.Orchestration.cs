using System.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed partial class CharactersAndGameSystemStep
{
    private static readonly (string Table, string[] Columns, string OldPrincipal, string NewPrincipal, string[] PrincipalColumns, string NewName)[] OwnerSwitches =
    [
        ("JournalParticipant", ["CampaignId", "CharacterId"], "CharacterMetadata", "Character", ["CampaignId", "Id"], "FK_JournalParticipant_Character_CampaignId_CharacterId"),
        ("CharacterItems", ["CampaignId", "CharacterId"], "CharacterMetadata", "Character", ["CampaignId", "Id"], "FK_CharacterItems_Character_CampaignId_CharacterId"),
        ("CharacterSkills", ["CampaignId", "CharacterId"], "CharacterMetadata", "Character", ["CampaignId", "Id"], "FK_CharacterSkills_Character_CampaignId_CharacterId"),
        ("BestiaryItemChoices", ["CampaignId", "CreatureId"], "BestiaryCreatures", "BestiaryCreature", ["CampaignId", "Id"], "FK_BestiaryItemChoices_BestiaryCreature_CampaignId_CreatureId"),
        ("BestiarySkillChoices", ["CampaignId", "CreatureId"], "BestiaryCreatures", "BestiaryCreature", ["CampaignId", "Id"], "FK_BestiarySkillChoices_BestiaryCreature_CampaignId_CreatureId")
    ];

    private static readonly (string Table, string Principal, string[] Columns, string[] PrincipalColumns)[] ArchiveLinks =
    [
        ("CampaignTemplates", "Campaign", ["CampaignId"], ["Id"]),
        ("CharacterMetadata", "Campaign", ["CampaignId"], ["Id"]),
        ("BestiaryCreatures", "Campaign", ["CampaignId"], ["Id"]),
        ("FormulaMetadata", "Campaign", ["CampaignId"], ["Id"]),
        ("ViewMetadata", "Campaign", ["CampaignId"], ["Id"]),
        ("CharacterAssignments", "CampaignMember", ["CampaignId", "UserId"], ["CampaignId", "UserId"])
    ];

    internal async Task<string> PreflightAsync(string? recordedMode, CancellationToken cancellationToken)
    {
        if (recordedMode is not null and not "upgrade")
            throw Diagnostic("DataMigration", "003.preflight.unsupported_mode");

        var history = await db.GetService<IHistoryRepository>().GetAppliedMigrationsAsync(cancellationToken);
        var hasEfBaseline = history.Any(row => row.MigrationId == EfMigrationId);

        await ValidateForeignKeyDatabaseBoundaryAsync(cancellationToken);
        await schema.ValidateWorldMaterialsTableShapeAsync(cancellationToken);
        if (await schema.GetWorldMaterialsCampaignForeignKeyNameAsync(allowMissing: true, cancellationToken) is not null)
            throw Diagnostic("WorldMaterials", "003.preflight.stage_two_fk_attached");
        await ValidateWorldSystemMaterialSchemaAsync(cancellationToken);
        var sourceTables = GetMigration(CampaignCalendarJournalStep.EfMigrationId)
            .UpOperations.OfType<CreateTableOperation>().ToArray();
        await ValidateLegacyOwnerSwitchShapesAsync(sourceTables, cancellationToken);
        var switchState = await ReadSwitchStateAsync(cancellationToken);
        var archiveState = await ReadArchiveStateAsync(cancellationToken);
        ValidateSwitchPrefix(switchState, archiveState, hasEfBaseline);
        await ValidateNoUnexpectedArchiveDependenciesAsync(cancellationToken, switchState);

        if (recordedMode is null &&
            (switchState.Any(state => state != 0) || archiveState.Any(detached => detached) || hasEfBaseline))
            throw Diagnostic(Id, "003.preflight.unowned_switch");

        await ValidateTargetDdlReachabilityAsync(requireComplete: false, cancellationToken);
        var hasData = await HasTargetDataAsync(cancellationToken);
        var requireCompleteCopies = switchState.Any(state => state != 0) || hasEfBaseline;
        var requireCompleteSchema = requireCompleteCopies || hasData;
        if (requireCompleteSchema)
            await ValidateTargetDdlReachabilityAsync(requireComplete: true, cancellationToken);
        await CaptureSourceAsync(cancellationToken);
        await ValidateTargetsAsync(
            resuming: recordedMode is not null,
            requireComplete: requireCompleteCopies,
            cancellationToken);
        return "upgrade";
    }

    internal async Task PrepareSchemaAsync(string mode, CancellationToken cancellationToken)
    {
        RequireUpgrade(mode);
        var migration = GetMigration(EfMigrationId);
        var tables = migration.UpOperations.OfType<CreateTableOperation>().ToArray();
        var indexes = migration.UpOperations.OfType<CreateIndexOperation>().ToArray();
        foreach (var table in tables)
        {
            if (await TableExistsAsync(table.Name, cancellationToken))
            {
                await ValidateStageThreeTableAsync(table, indexes, false, cancellationToken);
                continue;
            }
            await schema.ExecuteOperationAsync(table, cancellationToken);
            await ValidateStageThreeTableAsync(table, indexes, false, cancellationToken);
        }
        foreach (var index in indexes)
        {
            if (!await TableExistsAsync(index.Table, cancellationToken))
                throw Diagnostic(index.Table, "003.prepare.index_table_missing");
            if (!await schema.HasIndexShapeAsync(index.Table, index, cancellationToken))
                await schema.ExecuteOperationAsync(index, cancellationToken);
            if (!await schema.HasIndexShapeAsync(index.Table, index, cancellationToken))
                throw Diagnostic(index.Table, "003.prepare.index_unconfirmed");
            var table = tables.Single(item => item.Name == index.Table);
            await ValidateStageThreeTableAsync(table, indexes, false, cancellationToken);
        }
        await ValidateTargetSchemaAsync(requireComplete: true, cancellationToken);
        await ValidateWorldSystemMaterialSchemaAsync(cancellationToken);
    }

    internal async Task RebindAsync(string mode, CancellationToken cancellationToken)
    {
        RequireUpgrade(mode);
        await ValidateSourceAsync(cancellationToken);
        await ValidateTargetsAsync(resuming: true, requireComplete: true, cancellationToken);
        await ValidateTargetSchemaAsync(requireComplete: true, cancellationToken);
        await ValidateWorldSystemMaterialSchemaAsync(cancellationToken);
        await ValidateForeignKeyDatabaseBoundaryAsync(cancellationToken);
        await ValidateLegacyOwnerSwitchShapesAsync(
            GetMigration(CampaignCalendarJournalStep.EfMigrationId).UpOperations.OfType<CreateTableOperation>().ToArray(),
            cancellationToken);
        var states = await ReadSwitchStateAsync(cancellationToken);
        var archiveState = await ReadArchiveStateAsync(cancellationToken);
        ValidateSwitchPrefix(states, archiveState, hasEfBaseline: false);
        await ValidateAllJoinsAsync(cancellationToken);

        foreach (var (table, columns, oldPrincipal, newPrincipal, principalColumns, newName) in OwnerSwitches)
        {
            var oldShape = CampaignCalendarJournalStep.StageThreeForeignKey(columns, oldPrincipal, principalColumns, "old");
            var newShape = CampaignCalendarJournalStep.StageThreeForeignKey(columns, newPrincipal, principalColumns, newName);
            var current = await schema.ReadForeignKeysAsync(table, cancellationToken);
            if (current.Any(item => item.ShapeEquals(oldShape)))
            {
                await schema.ReplaceForeignKeyAsync(table, newShape, cancellationToken, oldShape);
            }
        }

        var finalStates = await ReadSwitchStateAsync(cancellationToken);
        if (finalStates.Any(state => state != 2))
            throw Diagnostic(Id, "003.rebind.owner_prefix_incomplete");
        await ValidateAllJoinsAsync(cancellationToken);

        foreach (var (table, principal, columns, principalColumns) in ArchiveLinks)
        {
            var expected = CampaignCalendarJournalStep.StageThreeForeignKey(
                columns, principal, principalColumns, "archive");
            var links = await schema.ReadForeignKeysAsync(table, cancellationToken);
            if (links.Any(link => link.ShapeEquals(expected)))
            {
                var existing = links.Single(link => link.ShapeEquals(expected));
                await CampaignMigrationSql.ExecuteAsync(
                    Connection,
                    $"ALTER TABLE {CampaignCalendarJournalStep.QuoteIdentifier(table)} DROP FOREIGN KEY {CampaignCalendarJournalStep.QuoteIdentifier(existing.Name)}",
                    cancellationToken);
                if ((await schema.ReadForeignKeysAsync(table, cancellationToken)).Any(link => link.ShapeEquals(expected)))
                    throw Diagnostic(table, "003.rebind.archive_fk_unconfirmed");
            }
        }
        var finalArchives = await ReadArchiveStateAsync(cancellationToken);
        if (finalArchives.Any(detached => !detached))
            throw Diagnostic(Id, "003.rebind.archive_prefix_incomplete");
        await ValidateNoUnexpectedArchiveDependenciesAsync(cancellationToken, finalStates);
        await ValidateAllJoinsAsync(cancellationToken);
    }

    internal async Task RecordEfBaselineAsync(CancellationToken cancellationToken)
    {
        await ValidateTargetSchemaAsync(requireComplete: true, cancellationToken);
        await ValidateWorldSystemMaterialSchemaAsync(cancellationToken);
        await ValidateFinalRelationshipStateAsync(cancellationToken);
        await ValidateAllJoinsAsync(cancellationToken);
        await ValidateTargetsAsync(resuming: true, requireComplete: true, cancellationToken);
        var history = db.GetService<IHistoryRepository>();
        var applied = await history.GetAppliedMigrationsAsync(cancellationToken);
        var migrationIds = CampaignMigrationRunner.EfMigrationIds;
        var targetIndex = Array.IndexOf(migrationIds, EfMigrationId);
        var expectedPrior = migrationIds.Take(targetIndex).ToArray();
        var expectedThroughTarget = migrationIds.Take(targetIndex + 1).ToArray();
        var target = GetMigration(EfMigrationId);
        var version = target.TargetModel.FindAnnotation("ProductVersion")?.Value as string ?? "9.0.11";
        if (applied.Count == expectedThroughTarget.Length)
        {
            if (!applied.Select(row => row.MigrationId)
                    .SequenceEqual(expectedThroughTarget, StringComparer.Ordinal) ||
                applied[^1].ProductVersion != version)
                throw Diagnostic("__CampaignMigrationsHistory", "003.ef_baseline.mismatch");
            return;
        }
        if (applied.Count != expectedPrior.Length ||
            !applied.Select(row => row.MigrationId).SequenceEqual(expectedPrior, StringComparer.Ordinal) ||
            !await history.ExistsAsync(cancellationToken))
            throw Diagnostic("__CampaignMigrationsHistory", "003.ef_baseline.predecessor");
        await CampaignMigrationSql.ExecuteAsync(
            Connection, history.GetInsertScript(new HistoryRow(EfMigrationId, version)), cancellationToken);
        var confirmed = await history.GetAppliedMigrationsAsync(cancellationToken);
        if (confirmed.Count != expectedThroughTarget.Length ||
            !confirmed.Select(row => row.MigrationId)
                .SequenceEqual(expectedThroughTarget, StringComparer.Ordinal) ||
            confirmed[^1].ProductVersion != version)
            throw Diagnostic("__CampaignMigrationsHistory", "003.ef_baseline.unconfirmed");
    }

    internal async Task VerifyAsync(string mode, CancellationToken cancellationToken)
    {
        RequireUpgrade(mode);
        await ValidateTargetSchemaAsync(requireComplete: true, cancellationToken);
        await ValidateWorldSystemMaterialSchemaAsync(cancellationToken);
        await ValidateFinalRelationshipStateAsync(cancellationToken);
        await ValidateAllJoinsAsync(cancellationToken);
        await ValidateSourceAsync(cancellationToken);
        await ValidateTargetsAsync(resuming: true, requireComplete: true, cancellationToken);
    }

    private async Task ValidateTargetSchemaAsync(bool requireComplete, CancellationToken cancellationToken)
    {
        var migration = GetMigration(EfMigrationId);
        var tables = migration.UpOperations.OfType<CreateTableOperation>().ToArray();
        var indexes = migration.UpOperations.OfType<CreateIndexOperation>().ToArray();
        foreach (var table in tables)
        {
            if (!await TableExistsAsync(table.Name, cancellationToken))
            {
                if (requireComplete)
                    throw Diagnostic(table.Name, "003.schema.table_missing");
                continue;
            }
            await ValidateStageThreeTableAsync(table, indexes, requireComplete, cancellationToken);
        }
    }

    private async Task ValidateWorldSystemMaterialSchemaAsync(CancellationToken cancellationToken)
    {
        var migration = GetMigration(WorldSystemMaterialsStep.EfMigrationId);
        var tables = migration.UpOperations.OfType<CreateTableOperation>().ToArray();
        var indexes = migration.UpOperations.OfType<CreateIndexOperation>().ToArray();
        foreach (var table in tables)
        {
            if (!await TableExistsAsync(table.Name, cancellationToken))
                throw Diagnostic(table.Name, "003.schema.material_table_missing");
            await schema.ValidateMaterialTargetTableShapeAsync(
                table, indexes.Where(index => index.Table == table.Name).ToArray(),
                requireComplete: true, cancellationToken);
        }
    }

    private async Task ValidateStageThreeTableAsync(
        CreateTableOperation table,
        IReadOnlyList<CreateIndexOperation> indexes,
        bool requireComplete,
        CancellationToken cancellationToken)
    {
        var expected = table.ForeignKeys.Select(CampaignCalendarJournalStep.ForeignKeyShape.From).ToArray();
        var allowed = expected.Select(item => CampaignCalendarJournalStep.StageThreeSupportIndex(item.Columns.ToArray())).ToArray();
        await schema.ValidateStageThreeTableShapeAsync(
            table, indexes.Where(index => index.Table == table.Name).ToArray(), requireComplete,
            expected, allowed, cancellationToken);
        var actual = await schema.ReadForeignKeysAsync(table.Name, cancellationToken);
        if (expected.Any(item => actual.Count(link =>
                link.ShapeEquals(item) && string.Equals(link.Name, item.Name, StringComparison.Ordinal)) != 1))
            throw Diagnostic(table.Name, "003.schema.foreign_key_name");
    }

    private Migration GetMigration(string id)
    {
        var assembly = db.GetService<IMigrationsAssembly>();
        if (!assembly.Migrations.TryGetValue(id, out var type))
            throw Diagnostic(id, "003.schema.migration_missing");
        return assembly.CreateMigration(type, db.Database.ProviderName
            ?? throw Diagnostic(id, "003.schema.provider_missing"));
    }

    private async Task ValidateLegacyOwnerSwitchShapesAsync(
        IReadOnlyList<CreateTableOperation> tables,
        CancellationToken cancellationToken)
    {
        var switchStates = await ReadSwitchStateAsync(cancellationToken);
        var archiveStates = await ReadArchiveStateAsync(cancellationToken);
        var migration = GetMigration(CampaignCalendarJournalStep.EfMigrationId);
        var indexes = migration.UpOperations.OfType<CreateIndexOperation>().ToArray();
        foreach (var table in tables)
        {
            if (!await TableExistsAsync(table.Name, cancellationToken))
                throw Diagnostic(table.Name, "003.schema.source_table_missing");
            var expected = table.ForeignKeys
                .Select(CampaignCalendarJournalStep.ForeignKeyShape.From).ToList();
            var allowedSupport = new List<CampaignCalendarJournalStep.IndexShape>();
            for (var index = 0; index < OwnerSwitches.Length; index++)
            {
                var item = OwnerSwitches[index];
                if (item.Table != table.Name)
                    continue;
                var old = CampaignCalendarJournalStep.StageThreeForeignKey(
                    item.Columns, item.OldPrincipal, item.PrincipalColumns, "old");
                var next = CampaignCalendarJournalStep.StageThreeForeignKey(
                    item.Columns, item.NewPrincipal, item.PrincipalColumns, item.NewName);
                expected.RemoveAll(link => link.ShapeEquals(old) || link.ShapeEquals(next));
                if (switchStates[index] is 0 or 1)
                    expected.Add(old);
                if (switchStates[index] is 1 or 2)
                    expected.Add(next);
                allowedSupport.Add(CampaignCalendarJournalStep.StageThreeSupportIndex(item.Columns));
                if (switchStates[index] is 1 or 2 &&
                    (await schema.ReadForeignKeysAsync(table.Name, cancellationToken))
                    .Single(link => link.ShapeEquals(next)).Name != item.NewName)
                    throw Diagnostic(item.Table, "003.schema.owner_fk_name");
            }
            for (var index = 0; index < ArchiveLinks.Length; index++)
            {
                var item = ArchiveLinks[index];
                if (item.Table != table.Name)
                    continue;
                var archive = CampaignCalendarJournalStep.StageThreeForeignKey(
                    item.Columns, item.Principal, item.PrincipalColumns, "archive");
                expected.RemoveAll(link => link.ShapeEquals(archive));
                if (!archiveStates[index])
                    expected.Add(archive);
                else
                    allowedSupport.Add(CampaignCalendarJournalStep.StageThreeSupportIndex(item.Columns));
            }
            if (table.Name == "WorldMaterials")
            {
                expected.RemoveAll(link => link.PrincipalTable == "Campaign" &&
                    link.Columns.SequenceEqual(new[] { "CampaignId" }, StringComparer.Ordinal));
                allowedSupport.Add(CampaignCalendarJournalStep.StageThreeSupportIndex(["CampaignId"]));
            }
            await schema.ValidateStageThreeTableShapeAsync(
                table,
                indexes.Where(index => index.Table == table.Name).ToArray(),
                true,
                expected,
                allowedSupport,
                cancellationToken);
        }
    }

    private async Task<int[]> ReadSwitchStateAsync(CancellationToken cancellationToken)
    {
        var states = new int[OwnerSwitches.Length];
        for (var index = 0; index < OwnerSwitches.Length; index++)
        {
            var item = OwnerSwitches[index];
            var links = await schema.ReadForeignKeysAsync(item.Table, cancellationToken);
            var old = CampaignCalendarJournalStep.StageThreeForeignKey(item.Columns, item.OldPrincipal, item.PrincipalColumns, "old");
            var next = CampaignCalendarJournalStep.StageThreeForeignKey(item.Columns, item.NewPrincipal, item.PrincipalColumns, item.NewName);
            var hasOld = links.Any(link => link.ShapeEquals(old));
            var hasNew = links.Any(link => link.ShapeEquals(next));
            states[index] = hasOld && hasNew ? 1 : hasOld ? 0 : hasNew ? 2 : -1;
        }
        return states;
    }

    private async Task<bool[]> ReadArchiveStateAsync(CancellationToken cancellationToken)
    {
        var states = new bool[ArchiveLinks.Length];
        for (var index = 0; index < ArchiveLinks.Length; index++)
        {
            var item = ArchiveLinks[index];
            var expected = CampaignCalendarJournalStep.StageThreeForeignKey(item.Columns, item.Principal, item.PrincipalColumns, "archive");
            var links = await schema.ReadForeignKeysAsync(item.Table, cancellationToken);
            if (links.Count(link => link.ShapeEquals(expected)) > 1)
                throw Diagnostic(item.Table, "003.schema.archive_fk_duplicate");
            states[index] = !links.Any(link => link.ShapeEquals(expected));
            if (links.Any(link => link.Columns.SequenceEqual(item.Columns, StringComparer.Ordinal) &&
                                  link.PrincipalTable == item.Principal && !link.ShapeEquals(expected)))
                throw Diagnostic(item.Table, "003.schema.archive_fk_shape");
        }
        return states;
    }

    private void ValidateSwitchPrefix(int[] switches, bool[] archives, bool hasEfBaseline)
    {
        var switchPhase = 0;
        foreach (var state in switches)
        {
            if (state < 0 ||
                state == 2 && switchPhase != 0 ||
                state == 1 && switchPhase != 0)
                throw Diagnostic(Id, "003.preflight.owner_order");
            if (state == 1)
                switchPhase = 1;
            else if (state == 0)
                switchPhase = 2;
        }
        var allSwitched = switches.All(state => state == 2);
        var sawAttached = false;
        foreach (var detached in archives)
        {
            if (!detached)
                sawAttached = true;
            else if (sawAttached || !allSwitched)
                throw Diagnostic(Id, "003.preflight.archive_order");
        }
        if (hasEfBaseline && (!allSwitched || archives.Any(detached => !detached)))
            throw Diagnostic(Id, "003.preflight.ef_before_switch");
    }

    private async Task ValidateAllJoinsAsync(CancellationToken cancellationToken)
    {
        foreach (var item in OwnerSwitches)
        {
            var old = CampaignCalendarJournalStep.StageThreeForeignKey(item.Columns, item.OldPrincipal, item.PrincipalColumns, "old");
            var next = CampaignCalendarJournalStep.StageThreeForeignKey(item.Columns, item.NewPrincipal, item.PrincipalColumns, item.NewName);
            await schema.ValidateJoinAsync(item.Table, old, cancellationToken);
            await schema.ValidateJoinAsync(item.Table, next, cancellationToken);
        }
    }

    private async Task ValidateFinalRelationshipStateAsync(CancellationToken cancellationToken)
    {
        await ValidateForeignKeyDatabaseBoundaryAsync(cancellationToken);
        var switches = await ReadSwitchStateAsync(cancellationToken);
        var archives = await ReadArchiveStateAsync(cancellationToken);
        if (switches.Any(state => state != 2) || archives.Any(detached => !detached))
            throw Diagnostic(Id, "003.verify.relationship_state");
        if (await schema.GetWorldMaterialsCampaignForeignKeyNameAsync(allowMissing: true, cancellationToken) is not null)
            throw Diagnostic("WorldMaterials", "003.verify.stage_two_fk_attached");
        await ValidateLegacyOwnerSwitchShapesAsync(
            GetMigration(CampaignCalendarJournalStep.EfMigrationId).UpOperations.OfType<CreateTableOperation>().ToArray(),
            cancellationToken);
        await ValidateNoUnexpectedArchiveDependenciesAsync(cancellationToken);
    }

    private async Task ValidateNoUnexpectedArchiveDependenciesAsync(
        CancellationToken cancellationToken,
        int[]? switchStates = null)
    {
        switchStates ??= await ReadSwitchStateAsync(cancellationToken);
        var rows = await CampaignMigrationSql.ReadAsync(Connection,
            """
            SELECT DISTINCT kcu.TABLE_NAME, kcu.REFERENCED_TABLE_NAME
            FROM information_schema.key_column_usage AS kcu
            WHERE kcu.REFERENCED_TABLE_SCHEMA = DATABASE()
              AND kcu.REFERENCED_TABLE_NAME IN ('CampaignTemplates', 'CharacterMetadata', 'BestiaryCreatures',
                                                'FormulaMetadata', 'ViewMetadata', 'CharacterAssignments')
            """,
            reader => (Table: reader.GetString(0), Principal: reader.GetString(1)),
            cancellationToken);
        var expected = new HashSet<(string Table, string Principal)>();
        for (var index = 0; index < OwnerSwitches.Length; index++)
        {
            var item = OwnerSwitches[index];
            var state = switchStates[index];
            if (state is 0 or 1)
                expected.Add((item.Table, item.OldPrincipal));
        }
        expected.Add(("CharacterAssignments", "CharacterMetadata"));
        if (rows.Any(row => !expected.Contains(row)) || expected.Any(row => !rows.Contains(row)))
            throw Diagnostic(Id, "003.verify.archive_dependency");
    }

    private static void RequireUpgrade(string mode)
    {
        if (mode != "upgrade")
            throw Diagnostic(Id, "003.phase.mode.unsupported");
    }

    private async Task ValidateForeignKeyDatabaseBoundaryAsync(CancellationToken cancellationToken)
    {
        var tables = GetMigration(CampaignCalendarJournalStep.EfMigrationId).UpOperations
            .OfType<CreateTableOperation>().Select(table => table.Name)
            .Concat(GetMigration(WorldSystemMaterialsStep.EfMigrationId).UpOperations
                .OfType<CreateTableOperation>().Select(table => table.Name))
            .Concat(GetMigration(EfMigrationId).UpOperations
                .OfType<CreateTableOperation>().Select(table => table.Name))
            .Concat(ArchiveLinks.Select(link => link.Table))
            .Distinct(StringComparer.Ordinal).ToArray();
        var names = tables.Select((_, index) => $"@table{index}").ToArray();
        var any = await CampaignMigrationSql.ReadAsync(
            Connection,
            $"""
            SELECT 1
            FROM information_schema.key_column_usage
            WHERE (TABLE_SCHEMA = DATABASE()
                   AND TABLE_NAME IN ({string.Join(", ", names)})
                   AND REFERENCED_TABLE_SCHEMA <> DATABASE())
               OR (REFERENCED_TABLE_SCHEMA = DATABASE()
                   AND REFERENCED_TABLE_NAME IN ({string.Join(", ", names)})
                   AND TABLE_SCHEMA <> DATABASE())
            LIMIT 1
            """,
            _ => true,
            cancellationToken,
            tables.Select((table, index) => new CampaignSqlParameter(names[index], table, DbType.String)).ToArray());
        if (any.Count != 0)
            throw Diagnostic(Id, "003.schema.cross_database_fk");
    }

    private async Task ValidateTargetDdlReachabilityAsync(
        bool requireComplete,
        CancellationToken cancellationToken)
    {
        var migration = GetMigration(EfMigrationId);
        var tables = migration.UpOperations.OfType<CreateTableOperation>().ToArray();
        var indexes = migration.UpOperations.OfType<CreateIndexOperation>().ToArray();
        var missingTableSeen = false;
        var allTablesCreated = true;
        foreach (var table in tables)
        {
            var exists = await TableExistsAsync(table.Name, cancellationToken);
            if (!exists)
            {
                missingTableSeen = true;
                allTablesCreated = false;
                if (requireComplete)
                    throw Diagnostic(table.Name, "003.schema.table_missing");
                continue;
            }
            if (missingTableSeen)
                throw Diagnostic(table.Name, "003.preflight.ddl_table_order");
            await ValidateStageThreeTableAsync(table, indexes, requireComplete, cancellationToken);
        }

        var missingIndexSeen = false;
        foreach (var index in indexes)
        {
            if (!await TableExistsAsync(index.Table, cancellationToken))
            {
                if (requireComplete)
                    throw Diagnostic(index.Table, "003.schema.index_table_missing");
                missingIndexSeen = true;
                continue;
            }
            var exists = await schema.HasIndexShapeAsync(index.Table, index, cancellationToken);
            var table = tables.Single(item => item.Name == index.Table);
            var autoSupport = table.ForeignKeys.Any(foreignKey =>
                foreignKey.Columns.SequenceEqual(index.Columns, StringComparer.Ordinal) && !index.IsUnique);
            if (exists && !autoSupport && !allTablesCreated)
                throw Diagnostic(index.Table, "003.preflight.ddl_index_before_tables");
            if (!exists && !autoSupport)
            {
                missingIndexSeen = true;
                if (requireComplete)
                    throw Diagnostic(index.Table, "003.schema.index_missing");
            }
            else if (exists && missingIndexSeen && !autoSupport)
            {
                throw Diagnostic(index.Table, "003.preflight.ddl_index_order");
            }
        }
    }
}
