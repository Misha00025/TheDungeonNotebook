using System.Data;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Tdn.Campaigns.Persistence;

public sealed class CampaignCalendarTransaction(CampaignDbContext db)
{
    public async Task<(IDbContextTransaction Transaction, long? Revision)> BeginAsync(int campaignId, CancellationToken ct)
    {
        var transaction = await db.Database.BeginTransactionAsync(ct);
        try
        {
            return (transaction, await CampaignCalendarRowLock.LockAsync(campaignId, transaction.GetDbTransaction(), ct));
        }
        catch
        {
            await transaction.DisposeAsync();
            throw;
        }
    }

    public static async Task CommitAsync(IDbContextTransaction transaction, CancellationToken ct)
    {
        try { await transaction.CommitAsync(ct); }
        catch (OperationCanceledException) { throw; }
        catch (DbUpdateException) { throw new CampaignStoreException(true); }
        catch (DbException) { throw new CampaignStoreException(true); }
    }
}

public static class CampaignCalendarRowLock
{
    public static async Task<long?> LockAsync(int campaignId, DbTransaction transaction, CancellationToken ct)
    {
        await using var command = transaction.Connection!.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = "SELECT `CalendarRevision` FROM `Campaigns` WHERE `Id` = @campaignId FOR UPDATE";
        var id = command.CreateParameter();
        id.ParameterName = "@campaignId";
        id.DbType = DbType.Int32;
        id.Value = campaignId;
        command.Parameters.Add(id);
        var value = await command.ExecuteScalarAsync(ct);
        return value is null or DBNull ? null : Convert.ToInt64(value);
    }
}
