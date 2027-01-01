using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Tdn.Campaigns.Campaigns;

namespace Tdn.Campaigns.Persistence;

public sealed class EfCampaignDeletionStore(
    CampaignDbContext db,
    ICampaignStore campaigns) : ICampaignDeletionStore
{
    public async Task<CampaignDeletionResult?> DeleteAsync(
        int campaignId,
        int? callerUserId,
        Func<CampaignAccessSnapshot?, CancellationToken, Task> authorize,
        CancellationToken cancellationToken)
    {
        IDbContextTransaction transaction;
        try
        {
            transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception exception) when (exception is DbException or DbUpdateException)
        {
            throw new CampaignStoreException(writeOutcomeUnknown: false);
        }

        await using var ownedTransaction = transaction;
        try
        {
            if (!await CampaignRowLock.LockAsync(
                    transaction.GetDbTransaction(),
                    campaignId,
                    cancellationToken))
                return null;

            var snapshot = await campaigns.GetAccessSnapshotAsync(
                campaignId,
                callerUserId,
                cancellationToken);
            await authorize(snapshot, cancellationToken);

            var recordIds = await db.JournalRecords.AsNoTracking()
                .Where(record => record.CampaignId == campaignId)
                .Select(record => record.Id)
                .ToArrayAsync(cancellationToken);
            var characterIds = await db.CharacterMetadata.AsNoTracking()
                .Where(character => character.CampaignId == campaignId)
                .Select(character => character.Id)
                .ToArrayAsync(cancellationToken);
            var creatureIds = await db.BestiaryCreatures.AsNoTracking()
                .Where(creature => creature.CampaignId == campaignId)
                .Select(creature => creature.Id)
                .ToArrayAsync(cancellationToken);
            var formulaIds = await db.FormulaMetadata.AsNoTracking()
                .Where(formula => formula.CampaignId == campaignId)
                .Select(formula => formula.Id)
                .ToArrayAsync(cancellationToken);
            var viewIds = await db.ViewMetadata.AsNoTracking()
                .Where(view => view.CampaignId == campaignId)
                .Select(view => view.Id)
                .ToArrayAsync(cancellationToken);

            await db.CharacterAssignments
                .Where(assignment => assignment.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.CharacterItems
                .Where(entry => entry.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.CharacterSkills
                .Where(entry => entry.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.BestiaryItems
                .Where(choice => choice.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.BestiarySkills
                .Where(choice => choice.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.JournalParticipants
                .Where(participant => participant.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.JournalRecords
                .Where(record => record.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.CharacterMetadata
                .Where(character => character.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.BestiaryCreatures
                .Where(creature => creature.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.FormulaMetadata
                .Where(formula => formula.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.ViewMetadata
                .Where(view => view.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.ItemDefinitions
                .Where(definition => definition.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.SkillDefinitions
                .Where(definition => definition.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.WorldMaterials
                .Where(material => material.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.SystemMaterials
                .Where(material => material.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.CampaignMembers
                .Where(member => member.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            await db.TemplateMetadata
                .Where(template => template.CampaignId == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            var deletedCampaigns = await db.Campaigns
                .Where(campaign => campaign.Id == campaignId)
                .ExecuteDeleteAsync(cancellationToken);
            if (deletedCampaigns != 1)
                throw new CampaignStoreException(writeOutcomeUnknown: false);

            try
            {
                await transaction.CommitAsync(cancellationToken);
            }
            catch (Exception)
            {
                throw new CampaignStoreException(writeOutcomeUnknown: true);
            }

            return new CampaignDeletionResult(recordIds, characterIds, creatureIds, formulaIds, viewIds);
        }
        catch (OperationCanceledException)
        {
            db.ChangeTracker.Clear();
            throw;
        }
        catch (CampaignStoreException)
        {
            db.ChangeTracker.Clear();
            throw;
        }
        catch (Exception exception) when (exception is DbException or DbUpdateException)
        {
            db.ChangeTracker.Clear();
            throw new CampaignStoreException(writeOutcomeUnknown: false);
        }
    }
}
