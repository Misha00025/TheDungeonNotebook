using MongoDB.Bson;
using MongoDB.Driver;
using Tdn.Campaigns.Journal;

namespace Tdn.Campaigns.Persistence;

public static class JournalDataDocument
{
    public const string CollectionName = "journalRecords";

    public static string DocumentId(Guid recordId) => recordId.ToString("D");
}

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
                    JournalDataDocument.DocumentId(recordId)))
                .FirstOrDefaultAsync(cancellationToken);
            if (document is null)
                return null;
            if (!document.TryGetValue("description", out var description) || !description.IsString)
                throw new JournalDataStoreException(writeOutcomeUnknown: false);
            return description.AsString;
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (MongoException) when (cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (MongoException)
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
            ["_id"] = JournalDataDocument.DocumentId(recordId),
            ["description"] = description
        };
        try
        {
            await Collection.ReplaceOneAsync(
                Builders<BsonDocument>.Filter.Eq("_id", JournalDataDocument.DocumentId(recordId)),
                document,
                new ReplaceOptions { IsUpsert = true },
                cancellationToken);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (MongoException) when (cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (MongoException)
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
                    JournalDataDocument.DocumentId(recordId)),
                cancellationToken);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (MongoException) when (cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (MongoException)
        {
            throw new JournalDataStoreException(writeOutcomeUnknown: true);
        }
    }

    private IMongoCollection<BsonDocument> Collection =>
        database.GetCollection<BsonDocument>(JournalDataDocument.CollectionName);
}
