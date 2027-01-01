using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

public sealed class EfCampaignMembershipStore(CampaignDbContext db, ICampaignStore campaignStore) : ICampaignMembershipStore
{
    public async Task<IReadOnlyList<CampaignMembership>> ListAsync(
        int campaignId,
        CancellationToken cancellationToken) =>
        await db.CampaignMembers.AsNoTracking()
            .Where(member => member.CampaignId == campaignId)
            .OrderBy(member => member.UserId)
            .Select(member => new CampaignMembership(member.UserId, member.IsAdmin))
            .ToArrayAsync(cancellationToken);

    public async Task<MembershipMutationResult> ChangeAsync(
        Subject subject,
        int campaignId,
        int userId,
        bool? isAdmin,
        Action<MembershipChangeContext> authorizeAndValidate,
        CancellationToken cancellationToken)
    {
        IDbContextTransaction? transaction = null;
        var writeStarted = false;
        try
        {
            transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            await CampaignRowLock.LockAsync(transaction.GetDbTransaction(), campaignId, cancellationToken);
            await CampaignMemberRowLock.LockAsync(transaction.GetDbTransaction(), campaignId, userId, cancellationToken);

            var caller = await campaignStore.GetAccessSnapshotAsync(
                campaignId,
                subject.Type == SubjectType.User ? subject.Id : null,
                cancellationToken);
            var target = await db.CampaignMembers.AsNoTracking()
                .Where(member => member.CampaignId == campaignId && member.UserId == userId)
                .Select(member => new MembershipTarget(member.UserId, member.IsAdmin))
                .SingleOrDefaultAsync(cancellationToken);
            var administratorCount = await db.CampaignMembers.AsNoTracking()
                .CountAsync(member => member.CampaignId == campaignId && member.IsAdmin, cancellationToken);
            authorizeAndValidate(new MembershipChangeContext(caller, target, administratorCount));

            CampaignMembership? result = null;
            var created = false;
            if (isAdmin is bool admin)
            {
                if (target is null)
                {
                    writeStarted = true;
                    db.CampaignMembers.Add(new CampaignMember
                    {
                        CampaignId = campaignId,
                        UserId = userId,
                        IsAdmin = admin
                    });
                    await db.SaveChangesAsync(cancellationToken);
                    created = true;
                }
                else
                {
                    writeStarted = true;
                    await db.CampaignMembers
                        .Where(member => member.CampaignId == campaignId && member.UserId == userId)
                        .ExecuteUpdateAsync(setters => setters.SetProperty(member => member.IsAdmin, admin), cancellationToken);
                }
                result = new CampaignMembership(userId, admin);
            }
            else
            {
                writeStarted = true;
                await db.CharacterAssignments
                    .Where(assignment => assignment.CampaignId == campaignId && assignment.UserId == userId)
                    .ExecuteDeleteAsync(cancellationToken);
                await db.CampaignMembers
                    .Where(member => member.CampaignId == campaignId && member.UserId == userId)
                    .ExecuteDeleteAsync(cancellationToken);
            }

            await transaction.CommitAsync(cancellationToken);
            return new MembershipMutationResult(result, created);
        }
        catch (OperationCanceledException)
        {
            db.ChangeTracker.Clear();
            throw;
        }
        catch (DbUpdateException)
        {
            db.ChangeTracker.Clear();
            throw new CampaignStoreException(writeStarted);
        }
        catch (DbException)
        {
            db.ChangeTracker.Clear();
            throw new CampaignStoreException(writeStarted);
        }
        finally
        {
            if (transaction is not null)
                await transaction.DisposeAsync();
        }
    }
}
