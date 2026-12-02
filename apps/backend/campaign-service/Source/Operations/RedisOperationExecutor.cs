using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Extensions.Options;
using StackExchange.Redis;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Configuration;

namespace Tdn.Campaigns.Operations;

public sealed class RedisOperationExecutor(
    Lazy<IConnectionMultiplexer> redis,
    IOptions<CharacterCreationOptions> options)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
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
        CancellationToken cancellationToken)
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
        var running = OperationRecord<TResult>.Running(fingerprint, owner);
        bool reserved;
        try
        {
            reserved = await database.StringSetAsync(key, JsonSerializer.Serialize(running, JsonOptions), options.Value.Retention, When.NotExists);
        }
        catch (RedisException)
        {
            throw RedisUnavailable();
        }

        if (!reserved)
            return ExistingResult(await ReadCurrentRecordAsync<TResult>(database, key), fingerprint, requestId);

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
            var completed = OperationRecord<TResult>.Completed(fingerprint, running.CreatedAt, result);
            if (!await CompleteAsync(database, key, owner, completed, options.Value.Retention, finalization.Token))
                throw OperationUnknown(requestId, resourceId);
            return result;
        }
        catch (DomainException exception) when (exception.Code is "publication_outcome_unknown" or "operation_outcome_unknown")
        {
            await MarkUnknownBestEffortAsync<TResult>(database, key, owner, fingerprint, running.CreatedAt);
            if (exception.Code == "publication_outcome_unknown")
                throw OperationUnknown(requestId, exception.ResourceId ?? resourceId);
            throw;
        }
        catch (Exception exception) when (writeStarted && exception is not DomainException { Code: "operation_outcome_unknown" })
        {
            await MarkUnknownBestEffortAsync<TResult>(database, key, owner, fingerprint, running.CreatedAt);
            throw OperationUnknown(requestId, resourceId);
        }
        catch (RedisException)
        {
            await MarkUnknownBestEffortAsync<TResult>(database, key, owner, fingerprint, running.CreatedAt);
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

    public async Task<RedisOperationStatus<TResult>> GetStatusAsync<TResult>(
        string scope,
        int campaignId,
        Subject subject,
        Guid requestId,
        CancellationToken cancellationToken)
        where TResult : class
    {
        cancellationToken.ThrowIfCancellationRequested();
        var key = BuildKey(scope, campaignId, subject, requestId);
        OperationRecord<TResult>? record;
        try
        {
            record = await ReadCurrentRecordAsync<TResult>(redis.Value.GetDatabase(), key);
        }
        catch (RedisException)
        {
            throw RedisUnavailable();
        }
        if (record is null)
            throw new DomainException(404, "operation_not_found", "The creation operation was not found.", resourceId: null, requestId: requestId);
        return new RedisOperationStatus<TResult>(requestId, record.State, record.Result);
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

    private async Task<bool> CompleteAsync<TResult>(IDatabase database, RedisKey key, string owner, OperationRecord<TResult> completed, TimeSpan retention, CancellationToken cancellationToken)
        where TResult : class =>
        (long)await database.ScriptEvaluateAsync(CompleteScript, [key], [owner, JsonSerializer.Serialize(completed, JsonOptions), RetentionMillisecondsFor(retention)]).WaitAsync(cancellationToken) == 1;

    private async Task MarkUnknownBestEffortAsync<TResult>(IDatabase database, RedisKey key, string owner, string fingerprint, DateTimeOffset createdAt)
        where TResult : class
    {
        try
        {
            var unknown = OperationRecord<TResult>.Unknown(fingerprint, createdAt);
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            await database.ScriptEvaluateAsync(UnknownScript, [key], [owner, JsonSerializer.Serialize(unknown, JsonOptions), RetentionMilliseconds])
                .WaitAsync(timeout.Token);
        }
        catch (Exception exception) when (exception is RedisException or OperationCanceledException or TimeoutException) { }
    }

    private static async Task<OperationRecord<TResult>?> ReadCurrentRecordAsync<TResult>(IDatabase database, RedisKey key)
        where TResult : class
    {
        try
        {
            var value = await database.StringGetAsync(key);
            return value.IsNull ? null : JsonSerializer.Deserialize<OperationRecord<TResult>>((string)value!, JsonOptions);
        }
        catch (Exception exception) when (exception is RedisException or JsonException)
        {
            throw RedisUnavailable();
        }
    }

    private static TResult ExistingResult<TResult>(OperationRecord<TResult>? record, string fingerprint, Guid requestId)
        where TResult : class
    {
        if (record is null)
            throw RedisUnavailable();
        if (!string.Equals(record.Fingerprint, fingerprint, StringComparison.Ordinal))
            throw new DomainException(409, "request_id_conflict", "The requestId was already used with a different command.", resourceId: null, requestId: requestId);
        return record.State switch
        {
            "completed" when record.Result is not null => record.Result,
            "running" => throw new DomainException(409, "operation_in_progress", "The creation operation is still in progress.", resourceId: null, requestId: requestId),
            _ => throw OperationUnknown(requestId)
        };
    }

    private string BuildKey(string scope, int campaignId, Subject subject, Guid requestId) =>
        $"{options.Value.KeyPrefix}{campaignId}:{subject.Type}:{subject.Id}:{scope}:{requestId:D}";

    private long RetentionMilliseconds => RetentionMillisecondsFor(options.Value.Retention);
    private static long RetentionMillisecondsFor(TimeSpan retention) => Math.Max(1L, (long)Math.Ceiling(retention.TotalMilliseconds));

    private static DomainException RedisUnavailable() => new(503, "dependency_unavailable", "The operation store is temporarily unavailable.");
    private static DomainException OperationUnknown(Guid requestId, object? resourceId = null) =>
        new(503, "operation_outcome_unknown", "The creation operation outcome could not be confirmed.", resourceId, requestId);

    private sealed record OperationRecord<TResult>(string State, string Fingerprint, string? Owner, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, TResult? Result)
        where TResult : class
    {
        public static OperationRecord<TResult> Running(string fingerprint, string owner)
        {
            var now = DateTimeOffset.UtcNow;
            return new("running", fingerprint, owner, now, now, null);
        }

        public static OperationRecord<TResult> Completed(string fingerprint, DateTimeOffset createdAt, TResult result)
        {
            var now = DateTimeOffset.UtcNow;
            return new("completed", fingerprint, null, createdAt, now, result);
        }

        public static OperationRecord<TResult> Unknown(string fingerprint, DateTimeOffset createdAt)
        {
            var now = DateTimeOffset.UtcNow;
            return new("unknown", fingerprint, null, createdAt, now, null);
        }
    }
}

public sealed record RedisOperationStatus<TResult>(Guid RequestId, string State, TResult? Result)
    where TResult : class;
