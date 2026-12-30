using MongoDB.Bson;
using MongoDB.Driver;
using Tdn.Campaigns.Calendars;

namespace Tdn.Campaigns.Persistence;

public sealed class MongoCampaignCalendarStore(IMongoDatabase database) : ICampaignCalendarStore
{
    public const string CollectionName = "campaignCalendars";

    public async Task<CampaignCalendar?> GetAsync(int campaignId, CancellationToken cancellationToken)
    {
        BsonDocument? document;
        try
        {
            document = await Collection.Find(Builders<BsonDocument>.Filter.Eq("_id", campaignId))
                .FirstOrDefaultAsync(cancellationToken);
        }
        catch (OperationCanceledException) { throw; }
        catch (MongoException) when (cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (MongoException)
        {
            throw new CampaignCalendarStoreException(unavailable: true);
        }
        catch (TimeoutException)
        {
            throw new CampaignCalendarStoreException(unavailable: true);
        }

        return document is null ? null : CampaignCalendarBsonCodec.Decode(campaignId, document);
    }

    public async Task<bool> CreateAsync(
        int campaignId,
        CampaignCalendar calendar,
        CancellationToken cancellationToken)
    {
        try
        {
            await Collection.InsertOneAsync(
                CampaignCalendarBsonCodec.Encode(campaignId, calendar),
                cancellationToken: cancellationToken);
            return true;
        }
        catch (MongoWriteException exception) when (exception.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            return false;
        }
        catch (OperationCanceledException) { throw; }
        catch (MongoException) when (cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (MongoException)
        {
            throw new CampaignCalendarStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
        catch (TimeoutException)
        {
            throw new CampaignCalendarStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
    }

    public async Task<bool> ReplaceIfUnchangedAsync(
        int campaignId,
        CampaignCalendar expected,
        CampaignCalendar replacement,
        CancellationToken cancellationToken)
    {
        try
        {
            var result = await Collection.ReplaceOneAsync(
                Expected(campaignId, expected),
                CampaignCalendarBsonCodec.Encode(campaignId, replacement),
                cancellationToken: cancellationToken);
            return result.MatchedCount == 1;
        }
        catch (OperationCanceledException) { throw; }
        catch (MongoException) when (cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (MongoException)
        {
            throw new CampaignCalendarStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
        catch (TimeoutException)
        {
            throw new CampaignCalendarStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
    }

    public async Task<bool> DeleteIfUnchangedAsync(
        int campaignId,
        CampaignCalendar expected,
        CancellationToken cancellationToken)
    {
        try
        {
            var result = await Collection.DeleteOneAsync(Expected(campaignId, expected), cancellationToken);
            return result.DeletedCount == 1;
        }
        catch (OperationCanceledException) { throw; }
        catch (MongoException) when (cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (MongoException)
        {
            throw new CampaignCalendarStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
        catch (TimeoutException)
        {
            throw new CampaignCalendarStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
    }

    private IMongoCollection<BsonDocument> Collection =>
        database.GetCollection<BsonDocument>(CollectionName);

    private static FilterDefinition<BsonDocument> Expected(int campaignId, CampaignCalendar calendar) =>
        Builders<BsonDocument>.Filter.Eq("_id", campaignId) &
        Builders<BsonDocument>.Filter.Eq("rules", CampaignCalendarBsonCodec.EncodeRules(calendar.Rules)) &
        Builders<BsonDocument>.Filter.Eq("currentDate", CampaignCalendarBsonCodec.EncodeDate(calendar.CurrentDate));
}
