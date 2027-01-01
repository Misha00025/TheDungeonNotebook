using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed class CampaignMigrationHostedService(IServiceScopeFactory scopeFactory) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        await scope.ServiceProvider
            .GetRequiredService<CampaignMigrationRunner>()
            .RunAsync(cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}

public static class CampaignMigrationServiceCollectionExtensions
{
    public static IServiceCollection AddCampaignMigrationRunner(this IServiceCollection services)
    {
        services.AddScoped<CampaignMigrationRunner>();
        services.AddScoped<CampaignCalendarJournalStep>(provider =>
        {
            var db = provider.GetRequiredService<CampaignDbContext>();
            return new CampaignCalendarJournalStep(
                db,
                provider.GetRequiredService<MongoDB.Driver.IMongoDatabase>(),
                provider.GetRequiredService<Microsoft.Extensions.Options.IOptions<Tdn.Campaigns.WorldContent.WorldContentOptions>>(),
                db.Database.GetDbConnection(),
                db.GetService<Microsoft.EntityFrameworkCore.Migrations.IMigrationsAssembly>(),
                db.GetService<Microsoft.EntityFrameworkCore.Migrations.IMigrationsSqlGenerator>(),
                db.GetService<Microsoft.EntityFrameworkCore.Migrations.IHistoryRepository>());
        });
        services.AddScoped<WorldSystemMaterialsStep>();
        services.AddScoped<CharactersAndGameSystemStep>();
        services.AddHostedService<CampaignMigrationHostedService>();
        return services;
    }
}
