using System.Data;
using System.Data.Common;

namespace Tdn.Campaigns.Persistence;

internal static class CampaignRowLock
{
    public static async Task<bool> LockAsync(DbTransaction transaction, int campaignId, CancellationToken cancellationToken)
    {
        await using var command = transaction.Connection!.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = "SELECT `Id` FROM `Campaign` WHERE `Id` = @campaignId FOR UPDATE";
        var parameter = command.CreateParameter();
        parameter.ParameterName = "@campaignId";
        parameter.DbType = DbType.Int32;
        parameter.Value = campaignId;
        command.Parameters.Add(parameter);
        return await command.ExecuteScalarAsync(cancellationToken) is not null;
    }
}
