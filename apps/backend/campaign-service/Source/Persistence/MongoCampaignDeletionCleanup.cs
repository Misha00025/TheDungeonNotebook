using MongoDB.Bson;
using MongoDB.Driver;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.WorldContent;

namespace Tdn.Campaigns.Persistence;

public sealed class MongoCampaignDeletionCleanup(
    IMongoDatabase database,
    IContentStore content,
    WorldMaterialService worldMaterials) : ICampaignDeletionCleanup
{
    public async Task DeleteSettingsAsync(int campaignId, CancellationToken cancellationToken)
    {
        await database.GetCollection<BsonDocument>(MongoCampaignSettingsStore.CollectionName)
            .DeleteOneAsync(
                Builders<BsonDocument>.Filter.Eq("_id", campaignId),
                cancellationToken);
    }

    public async Task DeleteCalendarAsync(int campaignId, CancellationToken cancellationToken)
    {
        await database.GetCollection<BsonDocument>(MongoCampaignCalendarStore.CollectionName)
            .DeleteOneAsync(
                Builders<BsonDocument>.Filter.Eq("_id", campaignId),
                cancellationToken);
    }

    public async Task DeleteJournalDataAsync(
        IReadOnlyCollection<Guid> recordIds,
        CancellationToken cancellationToken)
    {
        var collection = database.GetCollection<BsonDocument>(JournalDataDocument.CollectionName);
        foreach (var recordId in recordIds)
        {
            try
            {
                await collection.DeleteOneAsync(
                    Builders<BsonDocument>.Filter.Eq(
                        "_id",
                        JournalDataDocument.DocumentId(recordId)),
                    cancellationToken);
            }
            catch (Exception)
            {
            }
        }
    }

    public Task DeleteRetainedContentAsync(
        int campaignId,
        CancellationToken cancellationToken) =>
        content.DeleteCampaignAsync(campaignId, cancellationToken);

    public Task DeleteWorldContentAsync(
        int campaignId,
        CancellationToken cancellationToken) =>
        worldMaterials.DeleteCampaignBodiesAsync(campaignId, cancellationToken);
}
