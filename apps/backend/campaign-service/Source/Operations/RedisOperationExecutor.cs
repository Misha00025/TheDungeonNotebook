using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Extensions.Options;
using StackExchange.Redis;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Configuration;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Operations;

public sealed class RedisOperationExecutor(
    Lazy<IConnectionMultiplexer> redis,
    IOptions<CharacterCreationOptions> options)
{
    private const string RenewScript = "local v=redis.call('GET',KEYS[1]); if not v then return 0 end; local d=cjson.decode(v); if d.state~='running' or d.owner~=ARGV[1] then return 0 end; d.updatedAt=ARGV[3]; redis.call('SET',KEYS[1],cjson.encode(d),'PX',ARGV[2]); return 1";
    private const string CompleteScript = "local v=redis.call('GET',KEYS[1]); if not v then return 0 end; local d=cjson.decode(v); if d.state~='running' or d.owner~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2],'PX',ARGV[3]); return 1";
    private const string UnknownScript = "local v=redis.call('GET',KEYS[1]); if not v then return 0 end; local d=cjson.decode(v); if d.state~='running' or d.owner~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2],'PX',ARGV[3]); return 1";

    public async Task<TResult> ExecuteAsync<TResult>(
        string scope,
        int campaignId,
        Subject subject,
        Guid requestId,
        string fingerprint,
        Func<Guid, Func<CancellationToken, Task>, CancellationToken, Task<TResult>> publishAsync,
        CancellationToken cancellationToken,
        Func<string, JsonElement, CancellationToken, Task<TResult>>? readCompleted = null)
        where TResult : class
    {
        cancellationToken.ThrowIfCancellationRequested();
        var key = BuildKey(scope, campaignId, subject, requestId);
        IDatabase database;
        try
        {
            database = redis.Value.GetDatabase();
        }
        catch (RedisException)
        {
            throw RedisUnavailable();
        }

        var owner = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var running = OperationRecord.Running(fingerprint, owner);
        bool reserved;
        try
        {
            reserved = await database.StringSetAsync(key, JsonSerializer.Serialize(running, CampaignJsonOptions.Web), options.Value.Retention, When.NotExists);
        }
        catch (RedisException)
        {
            throw RedisUnavailable();
        }

        if (!reserved)
            return await ExistingResultAsync<TResult>(
                await ReadCurrentRecordAsync(database, key, requestId),
                fingerprint,
                requestId,
                readCompleted,
                cancellationToken);

        using var leaseCancellation = new CancellationTokenSource();
        var leaseLost = 0;
        var renewal = RenewLeaseAsync(database, key, owner, leaseCancellation.Token, () => Interlocked.Exchange(ref leaseLost, 1));
        var writeStarted = false;
        var resourceId = Guid.NewGuid();
        try
        {
            async Task EnsureLeaseAsync(CancellationToken token)
            {
                if (Volatile.Read(ref leaseLost) != 0 ||
                    !await RenewAsync(database, key, owner, token))
                {
                    Interlocked.Exchange(ref leaseLost, 1);
                    throw OperationUnknown(requestId, resourceId);
                }
                writeStarted = true;
            }

            var result = await publishAsync(resourceId, EnsureLeaseAsync, cancellationToken);
            using var finalization = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            var completed = OperationRecord.Completed(fingerprint, running.CreatedAt, JsonSerializer.SerializeToElement(result, CampaignJsonOptions.Web));
            if (!await CompleteAsync(database, key, owner, completed, options.Value.Retention, finalization.Token))
                throw OperationUnknown(requestId, resourceId);
            return result;
        }
        catch (DomainException exception) when (exception.Code == "publication_outcome_unknown")
        {
            await MarkUnknownBestEffortAsync(database, key, owner, fingerprint, running.CreatedAt);
            throw OperationUnknown(requestId, exception.ResourceId ?? resourceId);
        }
        catch (Exception exception) when (writeStarted && exception is not DomainException { Code: "publication_outcome_unknown" })
        {
            await MarkUnknownBestEffortAsync(database, key, owner, fingerprint, running.CreatedAt);
            throw OperationUnknown(requestId, resourceId);
        }
        catch (RedisException)
        {
            await MarkUnknownBestEffortAsync(database, key, owner, fingerprint, running.CreatedAt);
            if (writeStarted)
                throw OperationUnknown(requestId, resourceId);
            throw RedisUnavailable();
        }
        finally
        {
            leaseCancellation.Cancel();
            try { await renewal; } catch (OperationCanceledException) { }
        }
    }

    private async Task RenewLeaseAsync(IDatabase database, RedisKey key, string owner, CancellationToken cancellationToken, Action lost)
    {
        var interval = TimeSpan.FromTicks(Math.Max(TimeSpan.FromMilliseconds(1).Ticks, options.Value.Retention.Ticks / 3));
        using var timer = new PeriodicTimer(interval);
        try
        {
            while (await timer.WaitForNextTickAsync(cancellationToken))
            {
                if (!await RenewAsync(database, key, owner, cancellationToken))
                {
                    lost();
                    return;
                }
            }
        }
        catch (RedisException)
        {
            lost();
        }
    }

    private async Task<bool> RenewAsync(IDatabase database, RedisKey key, string owner, CancellationToken cancellationToken) =>
        (long)await database.ScriptEvaluateAsync(RenewScript, [key], [owner, RetentionMilliseconds, DateTimeOffset.UtcNow.ToString("O")]).WaitAsync(cancellationToken) == 1;

    private async Task<bool> CompleteAsync(IDatabase database, RedisKey key, string owner, OperationRecord completed, TimeSpan retention, CancellationToken cancellationToken) =>
        (long)await database.ScriptEvaluateAsync(CompleteScript, [key], [owner, JsonSerializer.Serialize(completed, CampaignJsonOptions.Web), RetentionMillisecondsFor(retention)]).WaitAsync(cancellationToken) == 1;

    private async Task MarkUnknownBestEffortAsync(IDatabase database, RedisKey key, string owner, string fingerprint, DateTimeOffset createdAt)
    {
        try
        {
            var unknown = OperationRecord.Unknown(fingerprint, createdAt);
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            await database.ScriptEvaluateAsync(UnknownScript, [key], [owner, JsonSerializer.Serialize(unknown, CampaignJsonOptions.Web), RetentionMilliseconds])
                .WaitAsync(timeout.Token);
        }
        catch (Exception exception) when (exception is RedisException or OperationCanceledException or TimeoutException) { }
    }

    private static async Task<OperationRecord?> ReadCurrentRecordAsync(
        IDatabase database, RedisKey key, Guid requestId)
    {
        try
        {
            var value = await database.StringGetAsync(key);
            if (value.IsNull) return null;
            var record = JsonSerializer.Deserialize<OperationRecord>((string)value!, CampaignJsonOptions.Web);
            return IsValid(record) ? record : throw OperationUnknown(requestId);
        }
        catch (JsonException)
        {
            throw OperationUnknown(requestId);
        }
        catch (RedisException)
        {
            throw RedisUnavailable();
        }
    }

    private static async Task<TResult> ExistingResultAsync<TResult>(
        OperationRecord? record,
        string fingerprint,
        Guid requestId,
        Func<string, JsonElement, CancellationToken, Task<TResult>>? readCompleted,
        CancellationToken cancellationToken)
        where TResult : class
    {
        if (record is null)
            throw RedisUnavailable();
        if ((readCompleted is null || record.State != "completed") &&
            !string.Equals(record.Fingerprint, fingerprint, StringComparison.Ordinal))
            throw AlreadyPublished(requestId);
        if (record.State == "running")
            throw new DomainException(409, "content_already_prepared", "The creation operation is still in progress.", resourceId: null, requestId: requestId);
        if (record.State != "completed" || record.Result is not { } result)
            throw OperationUnknown(requestId);
        if (readCompleted is not null)
            return await readCompleted(record.Fingerprint, result, cancellationToken);
        try
        {
            return JsonSerializer.Deserialize<TResult>(result.GetRawText(), CampaignJsonOptions.Web) ?? throw OperationUnknown(requestId);
        }
        catch (JsonException)
        {
            throw OperationUnknown(requestId);
        }
    }

    private static bool IsValid(OperationRecord? record) =>
        record is not null &&
        !string.IsNullOrEmpty(record.Fingerprint) &&
        record.State is "running" or "completed" or "unknown" &&
        (record.State == "running"
            ? !string.IsNullOrEmpty(record.Owner) && record.Result is null
            : record.Owner is null &&
              (record.State == "completed" ? record.Result is not null : record.Result is null));

    private string BuildKey(string scope, int campaignId, Subject subject, Guid requestId) =>
        $"{options.Value.KeyPrefix}{campaignId}:{subject.Type}:{subject.Id}:{scope}:{requestId:D}";

    private long RetentionMilliseconds => RetentionMillisecondsFor(options.Value.Retention);
    private static long RetentionMillisecondsFor(TimeSpan retention) => Math.Max(1L, (long)Math.Ceiling(retention.TotalMilliseconds));

    private static DomainException RedisUnavailable() => new(503, "dependency_unavailable", "The operation store is temporarily unavailable.");
    internal static DomainException OperationUnknown(Guid requestId, object? resourceId = null) =>
        new(503, "publication_outcome_unknown", "The creation operation outcome could not be confirmed.", resourceId, requestId);
    internal static DomainException AlreadyPublished(Guid requestId) =>
        new(409, "already_published", "The creation request is already in use.", resourceId: null, requestId: requestId);

    private sealed record OperationRecord(string State, string Fingerprint, string? Owner, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, JsonElement? Result)
    {
        public static OperationRecord Running(string fingerprint, string owner)
        {
            var now = DateTimeOffset.UtcNow;
            return new("running", fingerprint, owner, now, now, null);
        }

        public static OperationRecord Completed(string fingerprint, DateTimeOffset createdAt, JsonElement result)
        {
            var now = DateTimeOffset.UtcNow;
            return new("completed", fingerprint, null, createdAt, now, result);
        }

        public static OperationRecord Unknown(string fingerprint, DateTimeOffset createdAt)
        {
            var now = DateTimeOffset.UtcNow;
            return new("unknown", fingerprint, null, createdAt, now, null);
        }
    }
}
