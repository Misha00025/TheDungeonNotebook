using MongoDB.Bson;
using MongoDB.Driver;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Materials;

namespace Tdn.Campaigns.Persistence;

public sealed class MongoMaterialSettingsStore(IMongoDatabase database) : IMaterialSettingsStore
{
    public async Task<MaterialSettings?> GetAsync(
        MaterialArea area,
        int campaignId,
        CancellationToken cancellationToken)
    {
        BsonDocument? document;
        try
        {
            document = await database.GetCollection<BsonDocument>(CollectionName(area))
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
        if (document.ElementCount != 2 ||
            !document.TryGetValue("_id", out var id) ||
            !id.IsInt32 ||
            id.AsInt32 != campaignId ||
            !document.TryGetValue("types", out var storedTypes) ||
            !storedTypes.IsBsonArray)
            throw new CampaignSettingsStoreException(unavailable: false);

        var types = new List<MaterialType>();
        foreach (var storedType in storedTypes.AsBsonArray)
        {
            if (!storedType.IsBsonDocument)
                throw new CampaignSettingsStoreException(unavailable: false);

            var type = storedType.AsBsonDocument;
            if (type.ElementCount != 2 ||
                !type.TryGetValue("key", out var key) ||
                !key.IsString ||
                !type.TryGetValue("name", out var name) ||
                !name.IsString)
                throw new CampaignSettingsStoreException(unavailable: false);

            types.Add(new MaterialType(key.AsString, name.AsString));
        }

        try
        {
            return new MaterialSettings(types);
        }
        catch (MaterialDomainException)
        {
            throw new CampaignSettingsStoreException(unavailable: false);
        }
    }

    public async Task SetAsync(
        MaterialArea area,
        int campaignId,
        MaterialSettings value,
        CancellationToken cancellationToken)
    {
        var collection = database.GetCollection<BsonDocument>(CollectionName(area));
        var writeConcern = collection.Settings.WriteConcern ?? database.Settings.WriteConcern;
        if (writeConcern is { IsAcknowledged: false })
            collection = collection.WithWriteConcern(WriteConcern.Acknowledged);

        try
        {
            var result = await collection.UpdateOneAsync(
                Builders<BsonDocument>.Filter.Eq("_id", campaignId),
                Builders<BsonDocument>.Update.Set(
                    "types",
                    new BsonArray(value.Types.Select(type => new BsonDocument
                    {
                        ["key"] = type.Key,
                        ["name"] = type.Name
                    }))),
                new UpdateOptions { IsUpsert = true },
                cancellationToken);
            if (!result.IsAcknowledged)
                throw new CampaignSettingsStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
        catch (Exception exception) when (
            MongoStoreFailure.IsDependencyError(exception) && cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (CampaignSettingsStoreException)
        {
            throw;
        }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception))
        {
            throw new CampaignSettingsStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
    }

    internal static string CollectionName(MaterialArea area) =>
        area switch
        {
            MaterialArea.World => "worldMaterialSettings",
            MaterialArea.System => "systemMaterialSettings",
            _ => throw new ArgumentOutOfRangeException(nameof(area))
        };
}
