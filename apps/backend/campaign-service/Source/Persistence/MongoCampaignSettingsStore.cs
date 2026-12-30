using MongoDB.Bson;
using MongoDB.Driver;
using Tdn.Campaigns.Campaigns;

namespace Tdn.Campaigns.Persistence;

public sealed class MongoCampaignSettingsStore(IMongoDatabase database) : ICampaignSettingsStore
{
    public async Task<CampaignSettings?> GetAsync(int campaignId, CancellationToken cancellationToken)
    {
        BsonDocument? document;
        try
        {
            document = await database.GetCollection<BsonDocument>(CampaignMongoFormatV1.SettingsCollectionName)
                .Find(Builders<BsonDocument>.Filter.Eq("_id", campaignId))
                .FirstOrDefaultAsync(cancellationToken);
        }
        catch (Exception exception) when (
            MongoStoreFailure.IsDependencyError(exception) && cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception))
        {
            throw new CampaignSettingsStoreException(unavailable: true);
        }

        if (document is null)
            return null;
        if (!document.TryGetValue("_id", out var id) || !id.IsInt32 || id.AsInt32 != campaignId ||
            !document.TryGetValue("access", out var access) || !access.IsBsonDocument ||
            !access.AsBsonDocument.TryGetValue("membersCanReadDefinitions", out var value) || !value.IsBoolean)
            throw new CampaignSettingsStoreException(unavailable: false);

        return new CampaignSettings(new CampaignDefinitionAccessSettings(value.AsBoolean));
    }

    public async Task SetMembersCanReadDefinitionsAsync(
        int campaignId,
        bool value,
        CancellationToken cancellationToken)
    {
        try
        {
            await database.GetCollection<BsonDocument>(CampaignMongoFormatV1.SettingsCollectionName).UpdateOneAsync(
                Builders<BsonDocument>.Filter.Eq("_id", campaignId),
                Builders<BsonDocument>.Update.Set("access.membersCanReadDefinitions", value),
                new UpdateOptions { IsUpsert = true },
                cancellationToken);
        }
        catch (Exception exception) when (
            MongoStoreFailure.IsDependencyError(exception) && cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception))
        {
            throw new CampaignSettingsStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
    }
}
