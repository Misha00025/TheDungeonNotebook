using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using MongoDB.Driver;
using Tdn.Campaigns.Materials;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed partial class WorldSystemMaterialsStep
{
    public const string Id = "002_WorldSystemMaterials";
    public const string EfMigrationId = "20261231000100_WorldSystemMaterials";

    private readonly CampaignDbContext db;
    private readonly IMongoDatabase mongo;
    private readonly MarkdownFiles files;
    private readonly CampaignCalendarJournalStep schema;

    public WorldSystemMaterialsStep(
        CampaignDbContext db,
        IMongoDatabase mongo,
        MarkdownFiles files,
        CampaignCalendarJournalStep schema)
    {
        this.db = db;
        this.mongo = mongo;
        this.files = files;
        this.schema = schema;
    }

    private DbConnection Connection => db.Database.GetDbConnection();
    internal partial Task<string> PreflightAsync(string? recordedMode, CancellationToken cancellationToken);
    internal partial Task PrepareSchemaAsync(string mode, CancellationToken cancellationToken);
    internal partial Task CopyAsync(string mode, CancellationToken cancellationToken);
    internal partial Task RebindAsync(string mode, CancellationToken cancellationToken);
    internal partial Task RecordEfBaselineAsync(CancellationToken cancellationToken);
    internal partial Task VerifyAsync(string mode, CancellationToken cancellationToken);

    private static CampaignMigrationDiagnosticException Diagnostic(string key, string reason) =>
        new($"{reason} Key: {key}.");

    private static string QuoteIdentifier(string value) =>
        $"`{value.Replace("`", "``", StringComparison.Ordinal)}`";

    private static string FormatGuid(Guid id) => id.ToString("D");

    private sealed record SourceMaterial(
        Guid Id,
        int CampaignId,
        string Scope,
        string Kind,
        string Title,
        string Description,
        string TypeKey,
        string[] Tags,
        bool IsPublic)
    {
        public string Table => Scope == "world" ? "WorldMaterial" : "SystemMaterial";
    }

    private static readonly IReadOnlyDictionary<(string Scope, string Kind), string> TypeKeys =
        new Dictionary<(string Scope, string Kind), string>
        {
            [("world", "lore")] = "lore",
            [("world", "organizations")] = "organization",
            [("world", "locations")] = "location",
            [("system", "rules")] = "rule"
        };

    private readonly Dictionary<Guid, SourceMaterial> source = [];
    private Dictionary<string, string> sourceFileDigests = new(StringComparer.Ordinal);
    private readonly Dictionary<string, (Guid Id, MaterialDocument Document)> sourceDocumentPaths =
        new(StringComparer.Ordinal);
    private bool resuming;
    private bool hadEfBaseline;
    private bool sourceCaptured;
}
