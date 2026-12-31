using MongoDB.Bson;
using MongoDB.Driver;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Materials;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

public sealed class MongoCampaignDeletionCleanup(
    IMongoDatabase database,
    IContentStore content,
    MaterialFiles materialFiles) : ICampaignDeletionCleanup
{
    public async Task DeleteSettingsAsync(int campaignId, CancellationToken cancellationToken)
    {
        await database.GetCollection<BsonDocument>(CampaignMongoFormatV1.SettingsCollectionName)
            .DeleteOneAsync(
                Builders<BsonDocument>.Filter.Eq("_id", campaignId),
                cancellationToken);
    }

    public async Task DeleteCalendarAsync(int campaignId, CancellationToken cancellationToken)
    {
        await database.GetCollection<BsonDocument>(CampaignMongoFormatV1.CalendarCollectionName)
            .DeleteOneAsync(
                Builders<BsonDocument>.Filter.Eq("_id", campaignId),
                cancellationToken);
    }

    public async Task DeleteJournalDataAsync(
        IReadOnlyCollection<Guid> recordIds,
        CancellationToken cancellationToken)
    {
        var collection = database.GetCollection<BsonDocument>(CampaignMongoFormatV1.JournalCollectionName);
        foreach (var recordId in recordIds)
        {
            try
            {
                await collection.DeleteOneAsync(
                    Builders<BsonDocument>.Filter.Eq(
                        "_id",
                        CampaignMongoFormatV1.JournalDocumentId(recordId)),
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

    public async Task DeleteMaterialSettingsAsync(
        MaterialArea area,
        int campaignId,
        CancellationToken cancellationToken)
    {
        await database.GetCollection<BsonDocument>(MongoMaterialSettingsStore.CollectionName(area))
            .DeleteOneAsync(
                Builders<BsonDocument>.Filter.Eq("_id", campaignId),
                cancellationToken);
    }

    public Task DeleteMaterialContentAsync(
        int campaignId,
        CancellationToken cancellationToken) =>
        materialFiles.DeleteCampaignAsync(campaignId, cancellationToken);
}
