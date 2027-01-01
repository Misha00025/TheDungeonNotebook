using System.Text.Json;
using MongoDB.Bson;
using MongoDB.Driver;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Views;

namespace Tdn.Campaigns.Persistence;

public sealed class MongoSheetDataStore(IMongoDatabase database) :
    ITemplateDataStore, ISheetDataStore, IFormulaDataStore, ICharacterSettingsStore,
    IViewDataStore, IPresentationSettingsStore
{
    public Task<TemplateData> GetTemplateAsync(int campaignId, CancellationToken cancellationToken) =>
        ReadAsync(CampaignMongoFormatV3.TemplateCollection, campaignId,
            CampaignMongoFormatV3.ReadTemplate, () => TemplateData.Empty, cancellationToken);

    public Task SetTemplateAsync(int campaignId, TemplateData data, CancellationToken cancellationToken) =>
        ReplaceUpsertAsync(CampaignMongoFormatV3.TemplateCollection, campaignId,
            CampaignMongoFormatV3.Template(campaignId, data), cancellationToken);

    public Task<CharacterData> GetCharacterAsync(Guid id, CancellationToken cancellationToken) =>
        ReadAsync(CampaignMongoFormatV3.CharacterCollection, id,
            CampaignMongoFormatV3.ReadCharacter, () => CharacterData.Empty, cancellationToken);

    public Task<CreatureData> GetCreatureAsync(Guid id, CancellationToken cancellationToken) =>
        ReadAsync(CampaignMongoFormatV3.CreatureCollection, id,
            CampaignMongoFormatV3.ReadCreature, () => CreatureData.Empty, cancellationToken);

    public Task InsertCharacterAsync(Guid id, CharacterData data, CancellationToken cancellationToken) =>
        InsertAsync(CampaignMongoFormatV3.CharacterCollection, CampaignMongoFormatV3.Character(id, data), cancellationToken);

    public Task DeleteCharacterAsync(Guid id, CancellationToken cancellationToken) =>
        DeleteAsync(CampaignMongoFormatV3.CharacterCollection, id, cancellationToken);

    public Task DeleteCreatureAsync(Guid id, CancellationToken cancellationToken) =>
        DeleteAsync(CampaignMongoFormatV3.CreatureCollection, id, cancellationToken);

    public Task ChangeCharacterAsync(Guid id, IReadOnlyList<PreparedFieldChange> changes, CancellationToken cancellationToken) =>
        ChangeFieldsAsync(CampaignMongoFormatV3.CharacterCollection, id, changes, creature: false, cancellationToken);

    public Task ChangeCreatureAsync(Guid id, IReadOnlyList<PreparedFieldChange> changes, CancellationToken cancellationToken) =>
        ChangeFieldsAsync(CampaignMongoFormatV3.CreatureCollection, id, changes, creature: true, cancellationToken);

    public Task<FormulaContent> GetFormulaAsync(Guid id, CancellationToken cancellationToken) =>
        ReadAsync(CampaignMongoFormatV3.FormulaCollection, id, CampaignMongoFormatV3.ReadFormula,
            () => throw new SheetStoreException(unavailable: true), cancellationToken);

    public Task InsertFormulaAsync(Guid id, FormulaContent data, CancellationToken cancellationToken) =>
        InsertAsync(CampaignMongoFormatV3.FormulaCollection, CampaignMongoFormatV3.Formula(id, data), cancellationToken);

    public async Task SetFormulaAsync(Guid id, FormulaContent data, CancellationToken cancellationToken)
    {
        var collection = Acknowledged(CampaignMongoFormatV3.FormulaCollection);
        try
        {
            var result = await collection.ReplaceOneAsync(
                IdFilter(id), CampaignMongoFormatV3.Formula(id, data),
                new ReplaceOptions { IsUpsert = false }, cancellationToken);
            if (!result.IsAcknowledged)
                throw new SheetStoreException(unavailable: true, writeOutcomeUnknown: true);
            if (result.MatchedCount != 1)
                throw new SheetStoreException(unavailable: true);
        }
        catch (SheetStoreException) { throw; }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception) && cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception))
        {
            throw new SheetStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
    }

    public Task DeleteFormulaAsync(Guid id, CancellationToken cancellationToken) =>
        DeleteAsync(CampaignMongoFormatV3.FormulaCollection, id, cancellationToken);

    public Task<ViewData> GetViewAsync(Guid id, CancellationToken cancellationToken) =>
        ReadAsync(CampaignMongoFormatV3.ViewCollection, id,
            CampaignMongoFormatV3.ReadView, () => ViewData.Empty, cancellationToken);

    public Task SetViewAsync(Guid id, ViewData data, CancellationToken cancellationToken) =>
        ReplaceUpsertAsync(CampaignMongoFormatV3.ViewCollection, id,
            CampaignMongoFormatV3.View(id, data), cancellationToken);

    public Task DeleteViewAsync(Guid id, CancellationToken cancellationToken) =>
        DeleteAsync(CampaignMongoFormatV3.ViewCollection, id, cancellationToken);

    public Task<CharacterSettings?> GetCharacterSettingsAsync(int campaignId, CancellationToken cancellationToken) =>
        ReadAsync<CharacterSettings?, int>(CampaignMongoFormatV3.CharacterSettingsCollection, campaignId,
            CampaignMongoFormatV3.ReadCharacterSettings, () => null, cancellationToken);

    public Task SetCharacterSettingsAsync(int campaignId, CharacterSettings settings, CancellationToken cancellationToken) =>
        ReplaceUpsertAsync(CampaignMongoFormatV3.CharacterSettingsCollection, campaignId,
            CampaignMongoFormatV3.CharacterSettings(campaignId, settings), cancellationToken);

    public Task<PresentationSettings?> GetPresentationAsync(int campaignId, CancellationToken cancellationToken) =>
        ReadAsync<PresentationSettings?, int>(CampaignMongoFormatV3.PresentationSettingsCollection, campaignId,
            CampaignMongoFormatV3.ReadPresentation, () => null, cancellationToken);

    public Task SetPresentationAsync(int campaignId, PresentationSettings settings, CancellationToken cancellationToken) =>
        ReplaceUpsertAsync(CampaignMongoFormatV3.PresentationSettingsCollection, campaignId,
            CampaignMongoFormatV3.Presentation(campaignId, settings), cancellationToken);

    private async Task<T> ReadAsync<T, TId>(
        string collection,
        TId id,
        Func<TId, BsonDocument, T> decode,
        Func<T> missing,
        CancellationToken cancellationToken)
    {
        var document = await ReadDocumentAsync(collection, id!, cancellationToken);
        if (document is null) return missing();
        try { return decode(id, document); }
        catch (SheetStoreException) { throw; }
        catch (Exception exception) when (IsStoredDataError(exception)) { throw new SheetStoreException(unavailable: false); }
    }

    private async Task<BsonDocument?> ReadDocumentAsync(string collectionName, object id, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        try
        {
            return await database.GetCollection<BsonDocument>(collectionName)
                .Find(Builders<BsonDocument>.Filter.Eq("_id", MongoId(id)))
                .FirstOrDefaultAsync(cancellationToken);
        }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception) && cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception))
        {
            throw new SheetStoreException(unavailable: true);
        }
    }

    private async Task ReplaceUpsertAsync(
        string collectionName,
        object id,
        BsonDocument document,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        try
        {
            var result = await Acknowledged(collectionName).ReplaceOneAsync(
                Builders<BsonDocument>.Filter.Eq("_id", MongoId(id)),
                document, new ReplaceOptions { IsUpsert = true }, cancellationToken);
            if (!result.IsAcknowledged)
                throw new SheetStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
        catch (SheetStoreException) { throw; }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception) && cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception))
        {
            throw new SheetStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
    }

    private async Task InsertAsync(string collectionName, BsonDocument document, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        try
        {
            await Acknowledged(collectionName).InsertOneAsync(document, cancellationToken: cancellationToken);
        }
        catch (MongoWriteException exception) when (exception.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            throw new SheetStoreException(unavailable: false);
        }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception) && cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception))
        {
            throw new SheetStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
    }

    private async Task DeleteAsync(string collectionName, Guid id, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        try
        {
            var result = await Acknowledged(collectionName).DeleteOneAsync(IdFilter(id), cancellationToken);
            if (!result.IsAcknowledged)
                throw new SheetStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
        catch (SheetStoreException) { throw; }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception) && cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception))
        {
            throw new SheetStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
    }

    private async Task ChangeFieldsAsync(
        string collectionName,
        Guid id,
        IReadOnlyList<PreparedFieldChange> changes,
        bool creature,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (changes.Count == 0) return;
        var hasInstall = changes.Any(change => change.Value is not null || change.Range is not null);
        var pipelineSet = new BsonDocument();
        pipelineSet["baseValues"] = ChangedArray("baseValues", changes, "value");
        if (creature)
            pipelineSet["baseRanges"] = ChangedArray("baseRanges", changes, "range");
        var pipeline = PipelineDefinition<BsonDocument, BsonDocument>.Create(
            new[] { new BsonDocument("$set", pipelineSet) });
        try
        {
            var result = await Acknowledged(collectionName).UpdateOneAsync(
                IdFilter(id), Builders<BsonDocument>.Update.Pipeline(pipeline),
                new UpdateOptions { IsUpsert = hasInstall, Collation = new Collation("simple") },
                cancellationToken);
            if (!result.IsAcknowledged)
                throw new SheetStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
        catch (SheetStoreException) { throw; }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception) && cancellationToken.IsCancellationRequested)
        {
            throw new OperationCanceledException(cancellationToken);
        }
        catch (Exception exception) when (MongoStoreFailure.IsDependencyError(exception))
        {
            throw new SheetStoreException(unavailable: true, writeOutcomeUnknown: true);
        }
    }

    private static BsonDocument ChangedArray(
        string arrayName,
        IReadOnlyList<PreparedFieldChange> changes,
        string target)
    {
        var entries = new BsonArray(changes.Select(change => new BsonDocument
        {
            ["key"] = change.Key,
            ["record"] = target == "value"
                ? (change.Value is null ? BsonNull.Value : CampaignMongoFormatV3.BaseValue(change.Value))
                : (change.Range is null ? BsonNull.Value : CampaignMongoFormatV3.BaseRange(change.Range))
        }));
        var original = new BsonDocument("$ifNull", new BsonArray { "$" + arrayName, new BsonArray() });
        var matching = new BsonDocument("$filter", new BsonDocument
        {
            ["input"] = "$$changes", ["as"] = "change",
            ["cond"] = new BsonDocument("$eq", new BsonArray { "$$change.key", "$$item.key" })
        });
        var matchRecord = new BsonDocument("$arrayElemAt", new BsonArray { matching, 0 });
        var found = new BsonDocument("$gt", new BsonArray
        {
            new BsonDocument("$size", matching), 0
        });
        var record = new BsonDocument("$let", new BsonDocument
        {
            ["vars"] = new BsonDocument("change", matchRecord),
            ["in"] = "$$change.record"
        });
        var retained = new BsonDocument("$filter", new BsonDocument
        {
            ["input"] = "$$original", ["as"] = "item",
            ["cond"] = new BsonDocument("$or", new BsonArray
            {
                new BsonDocument("$not", new BsonArray { found }),
                new BsonDocument("$ne", new BsonArray { record, BsonNull.Value })
            })
        });
        var mapped = new BsonDocument("$map", new BsonDocument
        {
            ["input"] = retained, ["as"] = "item",
            ["in"] = new BsonDocument("$cond", new BsonArray
            {
                found, record, "$$item"
            })
        });
        var newRecords = new BsonDocument("$filter", new BsonDocument
        {
            ["input"] = "$$changes", ["as"] = "change",
            ["cond"] = new BsonDocument("$and", new BsonArray
            {
                new BsonDocument("$ne", new BsonArray { "$$change.record", BsonNull.Value }),
                new BsonDocument("$eq", new BsonArray
                {
                    new BsonDocument("$size", new BsonDocument("$filter", new BsonDocument
                    {
                        ["input"] = "$$original", ["as"] = "item",
                        ["cond"] = new BsonDocument("$eq", new BsonArray { "$$item.key", "$$change.key" })
                    })), 0
                })
            })
        });
        var appended = new BsonDocument("$map", new BsonDocument
        {
            ["input"] = newRecords, ["as"] = "change", ["in"] = "$$change.record"
        });
        var transformed = new BsonDocument("$concatArrays", new BsonArray { mapped, appended });
        return new BsonDocument("$let", new BsonDocument
        {
            ["vars"] = new BsonDocument
            {
                ["original"] = original,
                ["changes"] = new BsonDocument("$literal", entries)
            },
            ["in"] = transformed
        });
    }

    private IMongoCollection<BsonDocument> Acknowledged(string name)
    {
        var collection = database.GetCollection<BsonDocument>(name);
        var concern = collection.Settings.WriteConcern ?? database.Settings.WriteConcern;
        return concern is { IsAcknowledged: false }
            ? collection.WithWriteConcern(WriteConcern.Acknowledged)
            : collection;
    }

    private static FilterDefinition<BsonDocument> IdFilter(Guid id) =>
        Builders<BsonDocument>.Filter.Eq("_id", CampaignMongoFormatV3.Id(id));

    private static object MongoId(object id) => id is Guid guid ? CampaignMongoFormatV3.Id(guid) : id;

    private static bool IsStoredDataError(Exception exception) =>
        exception is BsonException or FormatException or InvalidOperationException or
            KeyNotFoundException or JsonException or ArgumentException or OverflowException;
}
