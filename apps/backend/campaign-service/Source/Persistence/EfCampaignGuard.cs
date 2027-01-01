using System.Data;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;

namespace Tdn.Campaigns.Persistence;

internal static class EfCampaignGuard
{
    internal static Task<TResult> WithSheetOwnerAsync<TResult>(
        CampaignDbContext db,
        int campaignId,
        Guid ownerId,
        string table,
        bool lockTemplate,
        Func<CancellationToken, Task<TResult>> operation,
        CancellationToken ct) =>
        ExecuteAsync(db, campaignId, RowLockMode.Shared, IsolationLevel.ReadCommitted, async (_, lockCt) =>
        {
            if (lockTemplate && !await EfDefinitionRowLocks.LockTemplateAsync(db, campaignId, false, lockCt))
                throw NotFound();
            if (!await EfCatalogRecordOperations.LockAsync(db, table, "Id", campaignId, ownerId, lockCt))
                throw NotFound();
            return await operation(lockCt);
        }, ct, NotFound);

    public static async Task<TResult> ExecuteAsync<TResult>(
        CampaignDbContext db,
        int campaignId,
        RowLockMode mode,
        IsolationLevel? isolationLevel,
        Func<DbTransaction, CancellationToken, Task<TResult>> operation,
        CancellationToken ct,
        Func<Exception>? missing = null,
        Func<CancellationToken, Task>? beforeCommit = null)
    {
        var transaction = isolationLevel is { } level
            ? await db.Database.BeginTransactionAsync(level, ct)
            : await db.Database.BeginTransactionAsync(ct);
        var commitStarted = false;
        try
        {
            if (!await CampaignRowLock.LockAsync(transaction.GetDbTransaction(), campaignId, ct, mode))
                throw missing?.Invoke() ?? new CampaignStoreException(writeOutcomeUnknown: false);
            var result = await operation(transaction.GetDbTransaction(), ct);
            await db.SaveChangesAsync(ct);
            if (beforeCommit is not null)
                await beforeCommit(ct);
            commitStarted = true;
            await transaction.CommitAsync(ct);
            return result;
        }
        catch (CampaignStoreException) when (!commitStarted)
        {
            db.ChangeTracker.Clear();
            throw;
        }
        catch (Exception) when (commitStarted)
        {
            db.ChangeTracker.Clear();
            throw new CampaignStoreException(writeOutcomeUnknown: true);
        }
        catch (Exception exception) when (exception is DbException or DbUpdateException)
        {
            db.ChangeTracker.Clear();
            throw new CampaignStoreException(writeOutcomeUnknown: false);
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
        finally
        {
            try { await transaction.DisposeAsync(); }
            catch when (!commitStarted) { }
            catch
            {
                db.ChangeTracker.Clear();
                throw new CampaignStoreException(writeOutcomeUnknown: true);
            }
        }
    }

    private static ApplicationFailureException NotFound() =>
        new(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");
}
