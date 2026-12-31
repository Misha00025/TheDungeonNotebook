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

    internal static string CollectionName(MaterialArea area) =>
        area switch
        {
            MaterialArea.World => "worldMaterialSettings",
            MaterialArea.System => "systemMaterialSettings",
            _ => throw new ArgumentOutOfRangeException(nameof(area))
        };
}
