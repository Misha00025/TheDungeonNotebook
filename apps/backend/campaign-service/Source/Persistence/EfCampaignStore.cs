using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

public sealed class EfCampaignStore(CampaignDbContext db) : ICampaignStore
{
    public Task<CampaignAccessSnapshot?> GetAccessSnapshotAsync(
        int campaignId,
        int? userId,
        CancellationToken cancellationToken) =>
        (from campaign in db.Campaigns.AsNoTracking()
         where campaign.Id == campaignId
         join member in db.CampaignMembers.AsNoTracking().Where(x => userId != null && x.UserId == userId)
             on campaign.Id equals member.CampaignId into members
         from member in members.DefaultIfEmpty()
         select new CampaignAccessSnapshot(
             new CampaignMetadata(campaign.Id, campaign.Name),
             member == null ? null : member.IsAdmin))
        .SingleOrDefaultAsync(cancellationToken);

    public async Task<CampaignListResult> ListAsync(
        CampaignListFilter filter,
        CancellationToken cancellationToken)
    {
        var campaigns = db.Campaigns.AsNoTracking();
        if (filter.SubjectType == SubjectType.User)
            campaigns = campaigns.Where(campaign => db.CampaignMembers.Any(member =>
                member.CampaignId == campaign.Id && member.UserId == filter.SubjectId));
        if (filter.CampaignId is int campaignId)
            campaigns = campaigns.Where(campaign => campaign.Id == campaignId);
        if (filter.Search is not null)
        {
            var search = filter.Search.ToLowerInvariant();
            campaigns = campaigns.Where(campaign => campaign.Name.ToLower().Contains(search));
        }

        var total = await campaigns.CountAsync(cancellationToken);
        IOrderedQueryable<Campaign> ordered = (filter.Sort, filter.Range.Direction) switch
        {
            (CampaignSort.Id, ListDirection.Descending) => campaigns.OrderByDescending(campaign => campaign.Id),
            (CampaignSort.Id, _) => campaigns.OrderBy(campaign => campaign.Id),
            (CampaignSort.Name, ListDirection.Descending) =>
                campaigns.OrderByDescending(campaign => campaign.Name).ThenBy(campaign => campaign.Id),
            (CampaignSort.Name, _) => campaigns.OrderBy(campaign => campaign.Name).ThenBy(campaign => campaign.Id),
            _ => throw new ArgumentOutOfRangeException(nameof(filter.Sort), filter.Sort, null)
        };
        var page = ordered.Skip(filter.Range.Offset);
        if (filter.Range.Limit is int limit)
            page = page.Take(limit);

        var items = await page
            .Select(campaign => new CampaignMetadata(campaign.Id, campaign.Name))
            .ToArrayAsync(cancellationToken);
        return new CampaignListResult(items, total);
    }

    public async Task<CampaignMetadata> CreateAsync(
        string name,
        int? administratorUserId,
        CancellationToken cancellationToken)
    {
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            var campaign = new Campaign(name);
            db.Campaigns.Add(campaign);
            await db.SaveChangesAsync(cancellationToken);

            db.TemplateMetadata.Add(new TemplateMetadata
            {
                CampaignId = campaign.Id,
                Name = name,
                Description = string.Empty
            });
            if (administratorUserId is int userId)
                db.CampaignMembers.Add(new CampaignMember
                {
                    CampaignId = campaign.Id,
                    UserId = userId,
                    IsAdmin = true
                });

            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return new CampaignMetadata(campaign.Id, campaign.Name);
        }
        catch (OperationCanceledException)
        {
            db.ChangeTracker.Clear();
            throw;
        }
        catch (DbUpdateException)
        {
            db.ChangeTracker.Clear();
            throw new CampaignStoreException(true);
        }
        catch (DbException)
        {
            db.ChangeTracker.Clear();
            throw new CampaignStoreException(true);
        }
    }

    public async Task<CampaignMetadata?> RenameAsync(
        int campaignId,
        string name,
        CancellationToken cancellationToken)
    {
        var affected = await ExecuteWriteAsync(() => db.Campaigns
            .Where(campaign => campaign.Id == campaignId)
            .ExecuteUpdateAsync(
                setters => setters.SetProperty(campaign => campaign.Name, name),
                cancellationToken));
        return affected == 1 ? new CampaignMetadata(campaignId, name) : null;
    }

    private static async Task<T> ExecuteWriteAsync<T>(Func<Task<T>> action)
    {
        try
        {
            return await action();
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (DbUpdateException)
        {
            throw new CampaignStoreException(true);
        }
        catch (DbException)
        {
            throw new CampaignStoreException(true);
        }
    }
}
