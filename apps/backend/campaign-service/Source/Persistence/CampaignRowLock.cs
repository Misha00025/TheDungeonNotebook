using System.Data;
using System.Data.Common;

namespace Tdn.Campaigns.Persistence;

internal enum RowLockMode { Exclusive, Shared }

internal static class CampaignRowLock
{
    public static async Task<bool> LockAsync(
        DbTransaction transaction, int campaignId, CancellationToken cancellationToken,
        RowLockMode mode = RowLockMode.Exclusive)
    {
        await using var command = transaction.Connection!.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = $"SELECT `Id` FROM `Campaign` WHERE `Id` = @campaignId FOR {(mode == RowLockMode.Shared ? "SHARE" : "UPDATE")}";
        var parameter = command.CreateParameter();
        parameter.ParameterName = "@campaignId";
        parameter.DbType = DbType.Int32;
        parameter.Value = campaignId;
        command.Parameters.Add(parameter);
        return await command.ExecuteScalarAsync(cancellationToken) is not null;
    }
}
