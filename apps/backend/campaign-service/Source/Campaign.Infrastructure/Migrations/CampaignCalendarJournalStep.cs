using System.Data.Common;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Options;
using MongoDB.Driver;
using Tdn.Campaigns.WorldContent;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed partial class CampaignCalendarJournalStep(
    CampaignDbContext db,
    IMongoDatabase mongo,
    IOptions<WorldContentOptions> worldContentOptions,
    DbConnection connection,
    IMigrationsAssembly migrationsAssembly,
    IMigrationsSqlGenerator migrationsSqlGenerator,
    IHistoryRepository historyRepository)
{
    public const string Id = "001_CampaignCalendarJournal";
    public const string EfMigrationId = "20261229000100_CampaignCalendarJournal";
    private static readonly string[] RetainedCollectionsV1 =
    [
        "campaignTemplates", "characterSheets", "formulaContents", "viewContents", "campaignPresentationConfigs",
        "itemAttributeDefinitions", "itemContents", "characterItemContents", "itemGroups",
        "skillAttributeDefinitions", "skillContents", "characterSkillContents", "skillGroups",
        "bestiarySheets", "bestiaryItemGroups", "bestiarySkillGroups"
    ];

    internal partial Task<string> PreflightAsync(
        string? recordedMode,
        CancellationToken cancellationToken);

    internal partial Task PrepareSchemaAsync(
        string mode,
        CancellationToken cancellationToken);

    internal partial Task CopyAsync(
        string mode,
        CancellationToken cancellationToken);

    internal partial Task RebindAsync(
        string mode,
        CancellationToken cancellationToken);

    internal partial Task VerifyAsync(
        string mode,
        CancellationToken cancellationToken);
}
