using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Tdn.Campaigns.Persistence;

internal static class EfDefinitionRowLocks
{
    internal static async Task<bool> LockTemplateAsync(
        CampaignDbContext db, int campaignId, bool exclusive, CancellationToken cancellationToken)
    {
        await using var command = db.Database.GetDbConnection().CreateCommand();
        command.Transaction = db.Database.CurrentTransaction!.GetDbTransaction();
        command.CommandText = $"SELECT `CampaignId` FROM `CampaignTemplate` WHERE `CampaignId` = @campaignId FOR {(exclusive ? "UPDATE" : "SHARE")}";
        var parameter = command.CreateParameter();
        parameter.ParameterName = "@campaignId";
        parameter.DbType = DbType.Int32;
        parameter.Value = campaignId;
        command.Parameters.Add(parameter);
        return await command.ExecuteScalarAsync(cancellationToken) is not null;
    }

    internal static async Task<IReadOnlySet<Guid>> LockFormulasAsync(
        CampaignDbContext db, int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken)
    {
        var owned = new HashSet<Guid>();
        foreach (var id in ids.Where(x => x != Guid.Empty).Distinct().OrderBy(x => x))
            if (await EfCatalogRecordOperations.LockAsync(db, "Formula", "Id", campaignId, id, cancellationToken))
                owned.Add(id);
        return owned;
    }
}
