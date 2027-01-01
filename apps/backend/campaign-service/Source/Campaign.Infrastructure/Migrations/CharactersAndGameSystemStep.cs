using System.Data;
using System.Data.Common;
using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Logging;
using MongoDB.Bson;
using MongoDB.Driver;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed partial class CharactersAndGameSystemStep(
    CampaignDbContext db,
    IMongoDatabase mongo,
    MarkdownFiles files,
    CampaignCalendarJournalStep schema,
    ILogger<CharactersAndGameSystemStep> logger)
{
    public const string Id = "003_CharactersAndGameSystem";
    public const string EfMigrationId = "20270101000100_CharactersAndGameSystem";
    private DbConnection Connection => db.Database.GetDbConnection();

    private readonly Dictionary<int, CampaignSource> campaigns = [];
    private readonly Dictionary<int, string> templateNames = [];
    private readonly Dictionary<Guid, CharacterSource> characters = [];
    private readonly Dictionary<Guid, CreatureSource> creatures = [];
    private readonly Dictionary<Guid, NamedSource> formulas = [];
    private readonly Dictionary<Guid, NamedSource> views = [];
    private readonly Dictionary<(int CampaignId, Guid CharacterId, int UserId), bool> assignments = [];
    private readonly Dictionary<(string Collection, int CampaignId, Guid OwnerId), BsonDocument> sourceDocuments = [];
    private readonly HashSet<(string Collection, int CampaignId, Guid OwnerId)> retainedOrphans = [];
    private readonly Dictionary<Guid, int> itemDefinitionCampaigns = [];
    private readonly Dictionary<Guid, int> skillDefinitionCampaigns = [];
    private readonly Dictionary<Guid, int> characterSkillCampaigns = [];
    private readonly HashSet<(int CampaignId, Guid Id)> itemDefinitionOwners = [];
    private readonly HashSet<(int CampaignId, Guid Id)> skillDefinitionOwners = [];
    private readonly HashSet<(int CampaignId, Guid Id)> characterSkillOwners = [];
    private readonly Dictionary<string, (long Count, string Digest)> sqlFingerprints = new(StringComparer.Ordinal);
    private readonly Dictionary<string, bool> sqlTablePresence = new(StringComparer.Ordinal);
    private readonly Dictionary<string, (long Count, string Digest)> mongoFingerprints = new(StringComparer.Ordinal);
    private readonly Dictionary<string, string> sourceFileFingerprints = new(StringComparer.Ordinal);
    private CharactersAndGameSystemConversion.Output? converted;
    private bool captured;
    private bool sourceRootExists;

    private sealed record CampaignSource(int Id, string Name);
    private sealed record CharacterSource(Guid Id, int CampaignId, string Name, int Importance);
    private sealed record CreatureSource(Guid Id, int CampaignId, string Name);
    private sealed record NamedSource(Guid Id, int CampaignId, string Name);
    private sealed record AssignmentSource(int CampaignId, Guid CharacterId, int UserId, bool CanWrite);
    private static readonly string[] SqlSnapshotTables =
    [
        "Campaign", "CampaignMember", "CampaignTemplates", "CharacterMetadata", "CharacterAssignments",
        "BestiaryCreatures", "FormulaMetadata", "ViewMetadata", "JournalRecord", "JournalParticipant",
        "WorldMaterial", "SystemMaterial", "ItemDefinitions", "SkillDefinitions", "CharacterItems",
        "CharacterSkills", "BestiaryItemChoices", "BestiarySkillChoices"
    ];

    private static readonly string[] PreservedSqlTables =
    [
        "Campaigns", "CampaignMembers", "CampaignCalendars", "JournalRecords", "JournalParticipants",
        "JournalStatuses", "WorldMaterials", "CatalogEntries", "CharacterCatalogEntries",
        "CatalogAdditionReceipts", "ItemAdditionReceipts", "SkillAdditionReceipts"
    ];

    private static readonly string[] TargetTables =
        ["CampaignTemplate", "Character", "BestiaryCreature", "Formula", "View", "CharacterAssignment"];

    private static readonly string[] TargetCollections =
    [
        "templateData", "characterData", "creatureData", "formulaData", "viewData",
        "characterSettings", "presentationSettings", "keyedSkillContents", "keyedCharacterSkillContents"
    ];

    private async Task CaptureSourceAsync(CancellationToken cancellationToken)
    {
        var currentCampaigns = await CampaignMigrationSql.ReadAsync(
            Connection, "SELECT `Id`, `Name` FROM `Campaign` ORDER BY `Id`",
            reader => new CampaignSource(reader.GetInt32(0), reader.GetString(1)), cancellationToken);
        var currentCharacters = await CampaignMigrationSql.ReadAsync(
            Connection, "SELECT `Id`, `CampaignId`, `Name`, `Importance` FROM `CharacterMetadata` ORDER BY `Id`",
            reader => new CharacterSource(reader.GetGuid(0), reader.GetInt32(1), reader.GetString(2), reader.GetInt32(3)),
            cancellationToken);
        var currentCreatures = await CampaignMigrationSql.ReadAsync(
            Connection, "SELECT `Id`, `CampaignId`, `Name` FROM `BestiaryCreatures` ORDER BY `Id`",
            reader => new CreatureSource(reader.GetGuid(0), reader.GetInt32(1), reader.GetString(2)), cancellationToken);
        var currentFormulas = await CampaignMigrationSql.ReadAsync(
            Connection, "SELECT `Id`, `CampaignId`, `Name` FROM `FormulaMetadata` ORDER BY `Id`",
            reader => new NamedSource(reader.GetGuid(0), reader.GetInt32(1), reader.GetString(2)), cancellationToken);
        var currentViews = await CampaignMigrationSql.ReadAsync(
            Connection, "SELECT `Id`, `CampaignId`, `Name` FROM `ViewMetadata` ORDER BY `Id`",
            reader => new NamedSource(reader.GetGuid(0), reader.GetInt32(1), reader.GetString(2)), cancellationToken);
        var currentTemplateNames = await CampaignMigrationSql.ReadAsync(
            Connection, "SELECT `CampaignId`, `Name` FROM `CampaignTemplates` ORDER BY `CampaignId`",
            reader => (CampaignId: reader.GetInt32(0), Name: reader.GetString(1)), cancellationToken);
        var currentAssignments = await CampaignMigrationSql.ReadAsync(
            Connection, "SELECT `CampaignId`, `CharacterId`, `UserId`, `CanWrite` FROM `CharacterAssignments` ORDER BY `CampaignId`, `CharacterId`, `UserId`",
            reader => new AssignmentSource(reader.GetInt32(0), reader.GetGuid(1), reader.GetInt32(2), reader.GetBoolean(3)),
            cancellationToken);
        var members = (await CampaignMigrationSql.ReadAsync(
            Connection, "SELECT `CampaignId`, `UserId` FROM `CampaignMember`",
            reader => (CampaignId: reader.GetInt32(0), UserId: reader.GetInt32(1)), cancellationToken)).ToHashSet();
        await RequireNoRowsAsync(
            "SELECT `CampaignId`, `CharacterId`, `UserId` FROM `CharacterAssignments` WHERE `CanWrite` NOT IN (0, 1)",
            "CharacterAssignments", cancellationToken);
        ValidateOwners(currentCampaigns, currentTemplateNames, currentCharacters, currentCreatures,
            currentFormulas, currentViews, currentAssignments, members);
        await ValidateLiveRelationshipsAsync(cancellationToken);
        campaigns.Clear();
        foreach (var item in currentCampaigns) campaigns.Add(item.Id, item);
        templateNames.Clear();
        foreach (var item in currentTemplateNames) templateNames.Add(item.CampaignId, item.Name);
        characters.Clear();
        foreach (var item in currentCharacters) characters.Add(item.Id, item);
        creatures.Clear();
        foreach (var item in currentCreatures) creatures.Add(item.Id, item);
        formulas.Clear();
        foreach (var item in currentFormulas) formulas.Add(item.Id, item);
        views.Clear();
        foreach (var item in currentViews) views.Add(item.Id, item);
        assignments.Clear();
        foreach (var item in currentAssignments)
            assignments.Add((item.CampaignId, item.CharacterId, item.UserId), item.CanWrite);
        await CaptureCatalogOwnersAsync(cancellationToken);

        sourceDocuments.Clear();
        retainedOrphans.Clear();
        foreach (var name in CharactersAndGameSystemConversion.SourceCollections)
        {
            var collection = mongo.GetCollection<BsonDocument>(name);
            using var cursor = await collection.Find(FilterDefinition<BsonDocument>.Empty).ToCursorAsync(cancellationToken);
            while (await cursor.MoveNextAsync(cancellationToken))
            foreach (var document in cursor.Current)
            {
                cancellationToken.ThrowIfCancellationRequested();
                if (!TryReadEnvelopeKey(name, document, out var key))
                    throw Diagnostic("MongoDB", "003.inventory.invalid_envelope");
                CharactersAndGameSystemConversion.ValidateEnvelope(key, document);
                var owned = IsPublishedOwner(key);
                if (owned)
                {
                    if (!sourceDocuments.TryAdd(key, document))
                        throw Diagnostic("MongoDB", $"003.inventory.duplicate_document.campaign={key.CampaignId}.owner={key.OwnerId:D}");
                }
                else if (IsProvenOrphan(key))
                {
                    retainedOrphans.Add(key);
                }
                else
                {
                    throw Diagnostic("MongoDB", $"003.inventory.owner_conflict.campaign={key.CampaignId}.owner={key.OwnerId:D}");
                }
            }
        }

        ValidateRequiredDocuments();
        await ValidateBestiaryGroupsAsync(cancellationToken);
        ValidateFormulaReferences();
        converted = CharactersAndGameSystemConversion.Convert(campaigns.Keys.ToArray(), sourceDocuments);
        ValidateConvertedInventory(converted);
        await CapturePagesAsync(converted, cancellationToken);
        await CaptureFingerprintsAsync(cancellationToken);
        captured = true;
        logger.LogInformation(
            "Migration {MigrationId} captured source inventory: campaigns={Campaigns}, owners={Owners}, documents={Documents}, retainedOrphans={Orphans}, omissions={Omissions}",
            Id, campaigns.Count, characters.Count + creatures.Count + formulas.Count + views.Count,
            sourceDocuments.Count, retainedOrphans.Count, converted.Omissions.Sum(x => x.Count));
        foreach (var category in converted.ExceptionCounts)
            logger.LogInformation("Migration {MigrationId} inventory category {Category} count {Count}",
                Id, category.Key, category.Value);
        foreach (var group in converted.Omissions.GroupBy(x => x.Kind, StringComparer.Ordinal))
            logger.LogInformation("Migration {MigrationId} omitted category {Category} count {Count}",
                Id, group.Key, group.Sum(x => x.Count));
        foreach (var omission in converted.Omissions.Where(x => x.Count != 0))
            logger.LogInformation(
                "Migration {MigrationId} omitted campaign {CampaignId} owner {OwnerId} category {Category} count {Count}",
                Id, omission.Owner.CampaignId, omission.Owner.OwnerId, omission.Kind, omission.Count);
        foreach (var exception in converted.Exceptions)
            logger.LogInformation(
                "Migration {MigrationId} exception campaign {CampaignId} owner {OwnerId} category {Category}",
                Id, exception.CampaignId, exception.OwnerId, exception.Category);
        foreach (var orphan in retainedOrphans)
            logger.LogInformation(
                "Migration {MigrationId} retained orphan campaign {CampaignId} owner {OwnerId} category {Category}",
                Id, orphan.CampaignId, orphan.OwnerId, orphan.Collection);
    }

    private void ValidateOwners(
        IReadOnlyList<CampaignSource> currentCampaigns,
        IReadOnlyList<(int CampaignId, string Name)> currentTemplateNames,
        IReadOnlyList<CharacterSource> currentCharacters,
        IReadOnlyList<CreatureSource> currentCreatures,
        IReadOnlyList<NamedSource> currentFormulas,
        IReadOnlyList<NamedSource> currentViews,
        IReadOnlyList<AssignmentSource> currentAssignments,
        IReadOnlySet<(int CampaignId, int UserId)> members)
    {
        var campaignIds = currentCampaigns.Select(x => x.Id).ToHashSet();
        if (campaignIds.Any(id => id <= 0) || currentCampaigns.Any(x => string.IsNullOrWhiteSpace(x.Name)) ||
            currentTemplateNames.Count != currentCampaigns.Count ||
            currentTemplateNames.Any(x => !campaignIds.Contains(x.CampaignId) || string.IsNullOrWhiteSpace(x.Name)) ||
            campaignIds.Count != currentCampaigns.Count ||
            currentCharacters.Any(x => x.Id == Guid.Empty || !campaignIds.Contains(x.CampaignId) ||
                                       string.IsNullOrWhiteSpace(x.Name) || !Enum.IsDefined((Tdn.Campaigns.Sheets.Importance)x.Importance)) ||
            currentCreatures.Any(x => x.Id == Guid.Empty || !campaignIds.Contains(x.CampaignId) || string.IsNullOrWhiteSpace(x.Name)) ||
            currentFormulas.Any(x => x.Id == Guid.Empty || !campaignIds.Contains(x.CampaignId) || string.IsNullOrWhiteSpace(x.Name)) ||
            currentViews.Any(x => x.Id == Guid.Empty || !campaignIds.Contains(x.CampaignId) || string.IsNullOrWhiteSpace(x.Name)))
            throw Diagnostic("SQL", "003.inventory.invalid_owner");
        var charactersById = currentCharacters.ToDictionary(x => x.Id);
        if (currentAssignments.Any(x => !charactersById.TryGetValue(x.CharacterId, out var character) ||
                                         character.CampaignId != x.CampaignId ||
                                         !members.Contains((x.CampaignId, x.UserId))))
            throw Diagnostic("CharacterAssignments", "003.inventory.invalid_assignment");
    }

    private bool IsPublishedOwner((string Collection, int CampaignId, Guid OwnerId) key) => key.Collection switch
    {
        CharactersAndGameSystemConversion.TemplateSource or CharactersAndGameSystemConversion.PresentationSource =>
            key.OwnerId == Guid.Empty && campaigns.ContainsKey(key.CampaignId),
        CharactersAndGameSystemConversion.CharacterSource =>
            characters.TryGetValue(key.OwnerId, out var character) && character.CampaignId == key.CampaignId,
        CharactersAndGameSystemConversion.CreatureSource =>
            creatures.TryGetValue(key.OwnerId, out var creature) && creature.CampaignId == key.CampaignId,
        CharactersAndGameSystemConversion.FormulaSource =>
            formulas.TryGetValue(key.OwnerId, out var formula) && formula.CampaignId == key.CampaignId,
        CharactersAndGameSystemConversion.ViewSource =>
            views.TryGetValue(key.OwnerId, out var view) && view.CampaignId == key.CampaignId,
        CharactersAndGameSystemConversion.SkillSource =>
            skillDefinitionCampaigns.TryGetValue(key.OwnerId, out var skillCampaign) && skillCampaign == key.CampaignId,
        CharactersAndGameSystemConversion.CharacterSkillSource =>
            characterSkillCampaigns.TryGetValue(key.OwnerId, out var characterSkillCampaign) &&
            characterSkillCampaign == key.CampaignId,
        "bestiaryItemGroups" or "bestiarySkillGroups" =>
            creatures.TryGetValue(key.OwnerId, out var groupCreature) && groupCreature.CampaignId == key.CampaignId,
        _ => false
    };

    private bool IsProvenOrphan((string Collection, int CampaignId, Guid OwnerId) key)
    {
        if (key.Collection is CharactersAndGameSystemConversion.TemplateSource or
            CharactersAndGameSystemConversion.PresentationSource)
            return key.OwnerId == Guid.Empty && !campaigns.ContainsKey(key.CampaignId);
        var ownerCampaign = key.Collection switch
        {
            CharactersAndGameSystemConversion.CharacterSource =>
                characters.TryGetValue(key.OwnerId, out var character) ? character.CampaignId : (int?)null,
            CharactersAndGameSystemConversion.CreatureSource =>
                creatures.TryGetValue(key.OwnerId, out var creature) ? creature.CampaignId : (int?)null,
            CharactersAndGameSystemConversion.FormulaSource =>
                formulas.TryGetValue(key.OwnerId, out var formula) ? formula.CampaignId : (int?)null,
            CharactersAndGameSystemConversion.ViewSource =>
                views.TryGetValue(key.OwnerId, out var view) ? view.CampaignId : (int?)null,
            CharactersAndGameSystemConversion.SkillSource =>
                skillDefinitionCampaigns.TryGetValue(key.OwnerId, out var skillCampaign) ? skillCampaign : (int?)null,
            CharactersAndGameSystemConversion.CharacterSkillSource =>
                characterSkillCampaigns.TryGetValue(key.OwnerId, out var characterSkillCampaign) ? characterSkillCampaign : (int?)null,
            "bestiaryItemGroups" or "bestiarySkillGroups" =>
                creatures.TryGetValue(key.OwnerId, out var groupCreature) ? groupCreature.CampaignId : (int?)null,
            _ => int.MinValue
        };
        if (ownerCampaign is int knownCampaign && knownCampaign != key.CampaignId)
            return false;
        return ownerCampaign is null && key.OwnerId != Guid.Empty;
    }

    private async Task CaptureCatalogOwnersAsync(CancellationToken cancellationToken)
    {
        await Capture(itemDefinitionOwners, "ItemDefinitions", cancellationToken);
        await Capture(skillDefinitionOwners, "SkillDefinitions", cancellationToken);
        await Capture(characterSkillOwners, "CharacterSkills", cancellationToken);
        itemDefinitionCampaigns.Clear();
        skillDefinitionCampaigns.Clear();
        characterSkillCampaigns.Clear();
        foreach (var owner in itemDefinitionOwners)
            if (owner.Id == Guid.Empty || !campaigns.ContainsKey(owner.CampaignId) || !itemDefinitionCampaigns.TryAdd(owner.Id, owner.CampaignId))
                throw Diagnostic("ItemDefinitions", "003.inventory.invalid_catalog_owner");
        foreach (var owner in skillDefinitionOwners)
            if (owner.Id == Guid.Empty || !campaigns.ContainsKey(owner.CampaignId) || !skillDefinitionCampaigns.TryAdd(owner.Id, owner.CampaignId))
                throw Diagnostic("SkillDefinitions", "003.inventory.invalid_catalog_owner");
        foreach (var owner in characterSkillOwners)
            if (owner.Id == Guid.Empty || !campaigns.ContainsKey(owner.CampaignId) || !characterSkillCampaigns.TryAdd(owner.Id, owner.CampaignId))
                throw Diagnostic("CharacterSkills", "003.inventory.invalid_catalog_owner");

        async Task Capture(HashSet<(int CampaignId, Guid Id)> target, string table, CancellationToken ct)
        {
            var rows = await CampaignMigrationSql.ReadAsync(Connection,
                $"SELECT `CampaignId`, `Id` FROM `{table}`",
                reader => (CampaignId: reader.GetInt32(0), Id: reader.GetGuid(1)), ct);
            target.Clear();
            target.UnionWith(rows);
        }
    }

    private static bool TryReadEnvelopeKey(
        string collection,
        BsonDocument document,
        out (string Collection, int CampaignId, Guid OwnerId) key)
    {
        key = default;
        if (!document.TryGetValue("campaignId", out var campaign) || !campaign.IsInt32 ||
            !document.TryGetValue("resourceId", out var resource) || !resource.IsString ||
            !Guid.TryParseExact(resource.AsString, "D", out var id))
            return false;
        key = (collection, campaign.AsInt32, id);
        return true;
    }

    private void ValidateRequiredDocuments()
    {
        foreach (var character in characters.Values)
            RequireDocument(CharactersAndGameSystemConversion.CharacterSource, character.CampaignId, character.Id);
        foreach (var creature in creatures.Values)
            RequireDocument(CharactersAndGameSystemConversion.CreatureSource, creature.CampaignId, creature.Id);
        foreach (var formula in formulas.Values)
            RequireDocument(CharactersAndGameSystemConversion.FormulaSource, formula.CampaignId, formula.Id);
        foreach (var view in views.Values)
            RequireDocument(CharactersAndGameSystemConversion.ViewSource, view.CampaignId, view.Id);
        foreach (var definition in skillDefinitionOwners)
            RequireDocument(CharactersAndGameSystemConversion.SkillSource, definition.CampaignId, definition.Id);
        foreach (var instance in characterSkillOwners)
            RequireDocument(CharactersAndGameSystemConversion.CharacterSkillSource, instance.CampaignId, instance.Id);
    }

    private async Task ValidateLiveRelationshipsAsync(CancellationToken cancellationToken)
    {
        await RequireNoRowsAsync(
            """
            SELECT p.`CampaignId`, p.`RecordId`, p.`CharacterId`
            FROM `JournalParticipant` AS p
            LEFT JOIN `JournalRecord` AS r
              ON r.`CampaignId` = p.`CampaignId` AND r.`Id` = p.`RecordId`
            LEFT JOIN `CharacterMetadata` AS c
              ON c.`CampaignId` = p.`CampaignId` AND c.`Id` = p.`CharacterId`
            WHERE p.`CampaignId` <= 0 OR p.`Side` NOT IN (0, 1) OR p.`Position` < 0
               OR LOWER(p.`RecordId`) = '00000000-0000-0000-0000-000000000000'
               OR (p.`CharacterId` IS NOT NULL AND LOWER(p.`CharacterId`) = '00000000-0000-0000-0000-000000000000')
               OR ((p.`CharacterId` IS NULL) = (p.`Name` IS NULL))
               OR (p.`Name` IS NOT NULL AND TRIM(p.`Name`) = '')
               OR r.`Id` IS NULL OR (p.`CharacterId` IS NOT NULL AND c.`Id` IS NULL)
            """, "JournalParticipant", cancellationToken);
        foreach (var table in new[] { "CharacterItems", "CharacterSkills" })
        {
            var definitionTable = table == "CharacterItems" ? "ItemDefinitions" : "SkillDefinitions";
            await RequireNoRowsAsync(
                $"""
                 SELECT e.`Id` FROM `{table}` AS e
                 LEFT JOIN `CharacterMetadata` AS c ON c.`CampaignId` = e.`CampaignId` AND c.`Id` = e.`CharacterId`
                 LEFT JOIN `{definitionTable}` AS d ON d.`CampaignId` = e.`CampaignId` AND d.`Id` = e.`CatalogEntryId`
                 WHERE e.`CampaignId` <= 0 OR e.`Id` = '00000000-0000-0000-0000-000000000000'
                    OR e.`CatalogEntryId` = '00000000-0000-0000-0000-000000000000'
                    OR c.`Id` IS NULL OR d.`Id` IS NULL
                 """, table, cancellationToken);
        }
        foreach (var (table, definitionTable) in new[]
                 {
                     ("BestiaryItemChoices", "ItemDefinitions"),
                     ("BestiarySkillChoices", "SkillDefinitions")
                 })
            await RequireNoRowsAsync(
                $"""
                 SELECT e.`Id` FROM `{table}` AS e
                 LEFT JOIN `BestiaryCreatures` AS c ON c.`CampaignId` = e.`CampaignId` AND c.`Id` = e.`CreatureId`
                 LEFT JOIN `{definitionTable}` AS d ON d.`CampaignId` = e.`CampaignId` AND d.`Id` = e.`CatalogEntryId`
                 WHERE e.`CampaignId` <= 0 OR e.`Id` = '00000000-0000-0000-0000-000000000000'
                    OR e.`CreatureId` = '00000000-0000-0000-0000-000000000000'
                    OR e.`CatalogEntryId` = '00000000-0000-0000-0000-000000000000'
                    OR c.`Id` IS NULL OR d.`Id` IS NULL
                 """, table, cancellationToken);
    }

    private async Task RequireNoRowsAsync(string sql, string area, CancellationToken cancellationToken)
    {
        var any = await CampaignMigrationSql.ReadAsync(Connection, sql,
            _ => true, cancellationToken);
        if (any.Count != 0)
            throw Diagnostic(area, "003.inventory.invalid_relationship");
    }

    private async Task ValidateBestiaryGroupsAsync(CancellationToken cancellationToken)
    {
        foreach (var (collectionName, definitionTable) in new[]
                 {
                     ("bestiaryItemGroups", "ItemDefinitions"),
                     ("bestiarySkillGroups", "SkillDefinitions")
                 })
        {
            using var cursor = await mongo.GetCollection<BsonDocument>(collectionName)
                .Find(FilterDefinition<BsonDocument>.Empty).ToCursorAsync(cancellationToken);
            while (await cursor.MoveNextAsync(cancellationToken))
            foreach (var envelope in cursor.Current)
            {
                if (!TryReadEnvelopeKey(collectionName, envelope, out var key))
                    throw Diagnostic(collectionName, "003.inventory.group_owner_mismatch");
                CharactersAndGameSystemConversion.ValidateEnvelope(key, envelope);
                if (!IsPublishedOwner(key))
                {
                    if (IsProvenOrphan(key))
                    {
                        retainedOrphans.Add(key);
                        continue;
                    }
                    throw Diagnostic(collectionName, $"003.inventory.group_owner_conflict.campaign={key.CampaignId}.owner={key.OwnerId:D}");
                }
                if (!envelope.TryGetValue("data", out var raw) || !raw.IsBsonDocument ||
                    !raw.AsBsonDocument.TryGetValue("Groups", out var groups) || !groups.IsBsonArray)
                    throw Diagnostic(collectionName, "003.inventory.invalid_group_data");
                foreach (var rawGroup in groups.AsBsonArray)
                {
                    if (!rawGroup.IsBsonDocument ||
                        !rawGroup.AsBsonDocument.TryGetValue("Alternatives", out var alternatives) ||
                        !alternatives.IsBsonArray || alternatives.AsBsonArray.Count == 0)
                        throw Diagnostic(collectionName, "003.inventory.invalid_group");
                    if (rawGroup.AsBsonDocument.TryGetValue("Chance", out var chance) && !chance.IsBsonNull &&
                        (!chance.IsNumeric || !double.IsFinite(chance.ToDouble()) || chance.ToDouble() is < 0 or > 1))
                        throw Diagnostic(collectionName, "003.inventory.invalid_group_chance");
                    foreach (var rawAlternative in alternatives.AsBsonArray)
                    {
                        if (!rawAlternative.IsBsonDocument ||
                            !rawAlternative.AsBsonDocument.TryGetValue("CatalogEntryId", out var idValue) ||
                            !idValue.IsString || !Guid.TryParseExact(idValue.AsString, "D", out var id) ||
                            !rawAlternative.AsBsonDocument.TryGetValue("Weight", out var weight) ||
                            !weight.IsInt32 || weight.AsInt32 <= 0 ||
                            !(definitionTable == "ItemDefinitions"
                                ? itemDefinitionOwners.Contains((key.CampaignId, id))
                                : skillDefinitionOwners.Contains((key.CampaignId, id))))
                            throw Diagnostic(collectionName, "003.inventory.invalid_group_alternative");
                    }
                }
            }
        }
    }

    private void RequireDocument(string collection, int campaignId, Guid id)
    {
        if (!sourceDocuments.ContainsKey((collection, campaignId, id)))
            throw Diagnostic(collection, $"003.inventory.required_document_missing.campaign={campaignId}.owner={id:D}");
    }

    private void ValidateFormulaReferences()
    {
        foreach (var (key, envelope) in sourceDocuments)
        {
            if (key.Collection is not (CharactersAndGameSystemConversion.TemplateSource or
                CharactersAndGameSystemConversion.SkillSource))
                continue;
            var data = envelope["data"].AsBsonDocument;
            IEnumerable<Guid> ids = key.Collection == CharactersAndGameSystemConversion.TemplateSource
                ? (data.TryGetValue("VirtualFields", out var fields) && fields.IsBsonArray
                    ? fields.AsBsonArray.Where(x => x.IsBsonDocument)
                        .Select(x => x.AsBsonDocument.GetValue("FormulaId", BsonNull.Value))
                        .Where(x => x.IsString && Guid.TryParseExact(x.AsString, "D", out _))
                        .Select(x => Guid.ParseExact(x.AsString, "D"))
                    : Enumerable.Empty<Guid>())
                : EnumerateModifierFormulaIds(data);
            if (ids.Any(id => !formulas.TryGetValue(id, out var formula) || formula.CampaignId != key.CampaignId))
                throw Diagnostic(key.Collection, "003.inventory.formula_owner_mismatch");
        }
    }

    private static IEnumerable<Guid> EnumerateModifierFormulaIds(BsonDocument data)
    {
        if (!data.TryGetValue("SkillActivation", out var activation) || !activation.IsBsonDocument ||
            !activation.AsBsonDocument.TryGetValue("Modifiers", out var modifiers) || !modifiers.IsBsonArray)
            yield break;
        foreach (var modifier in modifiers.AsBsonArray)
            if (modifier.IsBsonDocument && modifier.AsBsonDocument.TryGetValue("FormulaId", out var id) &&
                id.IsString && Guid.TryParseExact(id.AsString, "D", out var formulaId))
                yield return formulaId;
    }

    private void ValidateConvertedInventory(CharactersAndGameSystemConversion.Output output)
    {
        var unique = new HashSet<(string Collection, BsonValue Id)>();
        foreach (var document in output.Documents)
            if (!unique.Add((document.Collection, document.Id)))
                throw Diagnostic(document.Collection, "003.convert.duplicate_target_document");
        var expected = new HashSet<(string Collection, BsonValue Id)>();
        foreach (var (key, envelope) in sourceDocuments)
        {
            var collection = OutputCollections[key.Collection];
            var id = key.Collection switch
            {
                CharactersAndGameSystemConversion.TemplateSource or
                    CharactersAndGameSystemConversion.PresentationSource => new BsonInt32(key.CampaignId),
                CharactersAndGameSystemConversion.SkillSource or
                    CharactersAndGameSystemConversion.CharacterSkillSource => envelope["_id"].DeepClone(),
                _ => new BsonString(key.OwnerId.ToString("D"))
            };
            if (!expected.Add((collection, id)))
                throw Diagnostic(collection, "003.convert.source_key_collision");
        }
        if (expected.Count != unique.Count ||
            expected.Any(key => !unique.Contains(key)))
            throw Diagnostic("MongoDB", "003.convert.source_output_cardinality");
    }

    private async Task CapturePagesAsync(CharactersAndGameSystemConversion.Output output, CancellationToken cancellationToken)
    {
        await ValidatePageTreeAsync(output, requireComplete: false, cancellationToken);
    }

    private async Task CaptureFingerprintsAsync(CancellationToken cancellationToken)
    {
        sqlFingerprints.Clear();
        sqlTablePresence.Clear();
        foreach (var table in SqlSnapshotTables.Concat(PreservedSqlTables).Distinct(StringComparer.Ordinal))
        {
            var exists = await TableExistsAsync(table, cancellationToken);
            sqlTablePresence.Add(table, exists);
            if (!exists)
                continue;
            sqlFingerprints.Add(table, await CampaignCalendarJournalStep.HashTableAsync(Connection, table, cancellationToken));
        }
        mongoFingerprints.Clear();
        foreach (var name in CharactersAndGameSystemConversion.SourceCollections.Concat(new[]
                 {
                     "itemAttributeDefinitions", "itemContents", "characterItemContents", "itemGroups",
                     "skillAttributeDefinitions", "skillGroups", "bestiaryItemGroups", "bestiarySkillGroups",
                     "worldMaterialSettings", "systemMaterialSettings", "campaignSettings", "campaignCalendars",
                     "journalRecords"
                 }).Distinct(StringComparer.Ordinal))
            mongoFingerprints.Add(name, await CampaignCalendarJournalStep.HashMongoCollectionAsync(mongo, name, cancellationToken));
        var fileSnapshot = await ReadFileFingerprintsAsync(cancellationToken);
        sourceRootExists = fileSnapshot.RootExists;
        sourceFileFingerprints.Clear();
        foreach (var item in fileSnapshot.Files)
            sourceFileFingerprints.Add(item.Key, item.Value);
    }

    private async Task<(bool RootExists, Dictionary<string, string> Files)> ReadFileFingerprintsAsync(
        CancellationToken cancellationToken)
    {
        var filesByPath = new Dictionary<string, string>(StringComparer.Ordinal);
        var rootAttributes = TryGetAttributes(files.Root);
        if (rootAttributes is null)
        {
            var parent = Path.GetDirectoryName(files.Root);
            if (string.IsNullOrEmpty(parent))
                throw Diagnostic("WorldContent:RootPath", "003.files.root_unavailable");
            var parentAttributes = ReadFileAttributes(parent);
            if ((parentAttributes & FileAttributes.Directory) == 0 ||
                (parentAttributes & FileAttributes.ReparsePoint) != 0)
                throw Diagnostic("WorldContent:RootPath", "003.files.root_unavailable");
        }
        else if ((rootAttributes.Value & FileAttributes.Directory) == 0 ||
                 (rootAttributes.Value & FileAttributes.ReparsePoint) != 0)
            throw Diagnostic("WorldContent:RootPath", "003.files.unsafe_path");
        if (rootAttributes is not null)
            foreach (var path in EnumerateFiles(files.Root))
            {
                cancellationToken.ThrowIfCancellationRequested();
                var relative = Path.GetRelativePath(files.Root, path).Replace('\\', '/');
                if (relative.StartsWith("content/", StringComparison.Ordinal) &&
                    (relative.Contains("/characters/", StringComparison.Ordinal) ||
                     relative.Contains("/creatures/", StringComparison.Ordinal)))
                    continue;
                filesByPath.Add(relative, await HashFileAsync(path, cancellationToken));
            }
        return (rootAttributes is not null, filesByPath);
    }

    private static FileAttributes? TryGetAttributes(string path)
    {
        try
        {
            return File.GetAttributes(path);
        }
        catch (FileNotFoundException)
        {
            return null;
        }
        catch (DirectoryNotFoundException)
        {
            return null;
        }
        catch (UnauthorizedAccessException)
        {
            throw Diagnostic("WorldContent:RootPath", "003.files.root_inaccessible");
        }
    }

    private static IEnumerable<string> EnumerateFiles(string root)
    {
        var attributes = ReadFileAttributes(root);
        if ((attributes & FileAttributes.ReparsePoint) != 0 ||
            (attributes & FileAttributes.Directory) == 0)
            throw Diagnostic("WorldContent:RootPath", "003.files.unsafe_path");
        var pending = new Stack<string>();
        pending.Push(root);
        while (pending.TryPop(out var directory))
        foreach (var entry in Directory.EnumerateFileSystemEntries(directory))
        {
            var entryAttributes = ReadFileAttributes(entry);
            if ((entryAttributes & FileAttributes.ReparsePoint) != 0)
                throw Diagnostic("WorldContent:RootPath", "003.files.unsafe_path");
            if ((entryAttributes & FileAttributes.Directory) != 0)
                pending.Push(entry);
            else
                yield return entry;
        }
    }

    private static async Task<string> HashFileAsync(string path, CancellationToken cancellationToken)
    {
        try
        {
            await using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, true);
            return Convert.ToHexString(await SHA256.HashDataAsync(stream, cancellationToken));
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            throw Diagnostic("WorldContent:RootPath", "003.files.source_unreadable");
        }
    }

    private static FileAttributes ReadFileAttributes(string path)
    {
        try
        {
            return File.GetAttributes(path);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            throw Diagnostic("WorldContent:RootPath", "003.files.path_unreadable");
        }
    }

    private static CampaignMigrationDiagnosticException Diagnostic(string area, string category) =>
        new($"Migration 003 phase {(category.StartsWith("003.", StringComparison.Ordinal) ? category.Split('.')[1] : "inventory")} category {category}; area {area}.");
}
