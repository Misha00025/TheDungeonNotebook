using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Tdn.Campaigns;

namespace CampaignService.Tests;

public sealed class LegacyCatalogCleanupTests
{
    [Fact]
    public async Task StartupAlwaysRegistersOnlyTheMigrationHostedService()
    {
        const string sql = "Server=127.0.0.1;Database=unit_unused;User ID=unit_placeholder;";
        const string mongo = "mongodb://127.0.0.1:27017";
        await using var withoutMigrations = CampaignApplication.Build(["--MYSQL_CONNECTION_STRING", sql, "--MONGO_CONNECTION_STRING", mongo,
            "--MONGO_DATABASE", "unit_content", "--Database:ApplyMigrations", "false"]);
        var noMigrationServices = withoutMigrations.Services.GetServices<IHostedService>().ToArray();
        Assert.Single(noMigrationServices, service => service.GetType().Name == "CampaignMigrationHostedService");
        Assert.DoesNotContain(noMigrationServices, service => service.GetType().FullName == "Tdn.Campaigns.Configuration.LegacyCatalogCleanupService");

        await using var withMigrations = CampaignApplication.Build(["--MYSQL_CONNECTION_STRING", sql, "--MONGO_CONNECTION_STRING", mongo,
            "--MONGO_DATABASE", "unit_content", "--Database:ApplyMigrations", "true"]);
        var migrationServices = withMigrations.Services.GetServices<IHostedService>().ToArray();
        Assert.Single(migrationServices, service => service.GetType().Name == "CampaignMigrationHostedService");
        Assert.DoesNotContain(migrationServices, service => service.GetType().FullName == "Tdn.Campaigns.Configuration.LegacyCatalogCleanupService");
    }
}
