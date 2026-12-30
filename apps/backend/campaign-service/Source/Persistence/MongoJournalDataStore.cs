using MongoDB.Bson;
using MongoDB.Driver;
using Tdn.Campaigns.Journal;

namespace Tdn.Campaigns.Persistence;

public sealed class MongoJournalDataStore(IMongoDatabase database) : IJournalDataStore
{
    public async Task<string?> GetDescriptionAsync(
        int campaignId,
        Guid recordId,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        try
        {
            var document = await Collection
                .Find(Builders<BsonDocument>.Filter.Eq(
                    "_id",
                    CampaignMongoFormatV1.JournalDocumentId(recordId)))
                .FirstOrDefaultAsync(cancellationToken);
            if (document is null)
                return null;
            if (!document.TryGetValue("description", out var description) || !description.IsString)
                throw new JournalDataStoreException(writeOutcomeUnknown: false);
            return description.AsString;
        }
        catch (Exception exception) when (
            MongoStoreFailure.IsDependencyError(exception) && cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception))
        {
            throw new JournalDataStoreException(writeOutcomeUnknown: false);
        }
        catch (BsonException)
        {
            throw new JournalDataStoreException(writeOutcomeUnknown: false);
        }
    }

    public async Task SetDescriptionAsync(
        int campaignId,
        Guid recordId,
        string description,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var document = new BsonDocument
        {
            ["_id"] = CampaignMongoFormatV1.JournalDocumentId(recordId),
            ["description"] = description
        };
        try
        {
            await Collection.ReplaceOneAsync(
                Builders<BsonDocument>.Filter.Eq("_id", CampaignMongoFormatV1.JournalDocumentId(recordId)),
                document,
                new ReplaceOptions { IsUpsert = true },
                cancellationToken);
        }
        catch (Exception exception) when (
            MongoStoreFailure.IsDependencyError(exception) && cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception))
        {
            throw new JournalDataStoreException(writeOutcomeUnknown: true);
        }
    }

    public async Task DeleteAsync(
        int campaignId,
        Guid recordId,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        try
        {
            await Collection.DeleteOneAsync(
                Builders<BsonDocument>.Filter.Eq(
                    "_id",
                    CampaignMongoFormatV1.JournalDocumentId(recordId)),
                cancellationToken);
        }
        catch (Exception exception) when (
            MongoStoreFailure.IsDependencyError(exception) && cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception))
        {
            throw new JournalDataStoreException(writeOutcomeUnknown: true);
        }
    }

    private IMongoCollection<BsonDocument> Collection =>
        database.GetCollection<BsonDocument>(CampaignMongoFormatV1.JournalCollectionName);
}
