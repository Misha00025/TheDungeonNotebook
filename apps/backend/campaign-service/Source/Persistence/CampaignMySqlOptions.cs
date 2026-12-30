using Microsoft.EntityFrameworkCore;
using Pomelo.EntityFrameworkCore.MySql.Infrastructure;

namespace Tdn.Campaigns.Persistence;

public static class CampaignMySqlOptions
{
    public static DbContextOptionsBuilder UseCampaignMySql(
        this DbContextOptionsBuilder options,
        string connectionString,
        Version serverVersion) =>
        options.UseMySql(
            connectionString,
            new MySqlServerVersion(serverVersion),
            mysql => mysql.MigrationsHistoryTable("__CampaignMigrationsHistory"));
}
