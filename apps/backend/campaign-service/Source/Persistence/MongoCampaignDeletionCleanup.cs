using MongoDB.Bson;
using MongoDB.Driver;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Materials;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

public sealed class MongoCampaignDeletionCleanup(
    IMongoDatabase database,
    IContentStore content,
    MarkdownFiles markdownFiles) : ICampaignDeletionCleanup
{
    public async Task DeleteSettingsAsync(int campaignId, CancellationToken cancellationToken)
    {
        await DeleteCampaignDocumentAsync(CampaignMongoFormatV1.SettingsCollectionName, campaignId, cancellationToken);
    }

    public async Task DeleteCalendarAsync(int campaignId, CancellationToken cancellationToken)
    {
        await DeleteCampaignDocumentAsync(CampaignMongoFormatV1.CalendarCollectionName, campaignId, cancellationToken);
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

    public Task DeleteCharacterDataAsync(IReadOnlyCollection<Guid> characterIds, CancellationToken cancellationToken) =>
        DeleteUuidDocumentsAsync(CampaignMongoFormatV3.CharacterCollection, characterIds, cancellationToken);

    public Task DeleteCreatureDataAsync(IReadOnlyCollection<Guid> creatureIds, CancellationToken cancellationToken) =>
        DeleteUuidDocumentsAsync(CampaignMongoFormatV3.CreatureCollection, creatureIds, cancellationToken);

    public Task DeleteFormulaDataAsync(IReadOnlyCollection<Guid> formulaIds, CancellationToken cancellationToken) =>
        DeleteUuidDocumentsAsync(CampaignMongoFormatV3.FormulaCollection, formulaIds, cancellationToken);

    public Task DeleteViewDataAsync(IReadOnlyCollection<Guid> viewIds, CancellationToken cancellationToken) =>
        DeleteUuidDocumentsAsync(CampaignMongoFormatV3.ViewCollection, viewIds, cancellationToken);

    public Task DeleteTemplateDataAsync(int campaignId, CancellationToken cancellationToken) =>
        DeleteCampaignDocumentAsync(CampaignMongoFormatV3.TemplateCollection, campaignId, cancellationToken);

    public Task DeleteCharacterSettingsAsync(int campaignId, CancellationToken cancellationToken) =>
        DeleteCampaignDocumentAsync(CampaignMongoFormatV3.CharacterSettingsCollection, campaignId, cancellationToken);

    public Task DeletePresentationSettingsAsync(int campaignId, CancellationToken cancellationToken) =>
        DeleteCampaignDocumentAsync(CampaignMongoFormatV3.PresentationSettingsCollection, campaignId, cancellationToken);

    public async Task DeleteMaterialSettingsAsync(
        MaterialArea area,
        int campaignId,
        CancellationToken cancellationToken)
    {
        await DeleteCampaignDocumentAsync(
            MongoMaterialSettingsStore.CollectionName(area), campaignId, cancellationToken);
    }

    public Task DeleteCampaignContentAsync(
        int campaignId,
        CancellationToken cancellationToken) =>
        markdownFiles.DeleteCampaignAsync(campaignId, cancellationToken);

    private async Task DeleteUuidDocumentsAsync(
        string collectionName,
        IReadOnlyCollection<Guid> ids,
        CancellationToken cancellationToken)
    {
        if (ids.Count == 0)
            return;

        await database.GetCollection<BsonDocument>(collectionName)
            .DeleteManyAsync(
                Builders<BsonDocument>.Filter.In("_id", ids.Select(CampaignMongoFormatV3.Id)),
                cancellationToken);
    }

    private async Task DeleteCampaignDocumentAsync(
        string collectionName,
        int campaignId,
        CancellationToken cancellationToken)
    {
        await database.GetCollection<BsonDocument>(collectionName)
            .DeleteOneAsync(
                Builders<BsonDocument>.Filter.Eq("_id", campaignId),
                cancellationToken);
    }
}
