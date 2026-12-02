using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;
using StackExchange.Redis;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Configuration;

namespace Tdn.Campaigns.Sheets;

public sealed class CharacterCreationExecutor(
    Lazy<IConnectionMultiplexer> redis,
    IOptions<CharacterCreationOptions> options,
    SheetService sheets)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private const string RenewScript = "local v=redis.call('GET',KEYS[1]); if not v then return 0 end; local d=cjson.decode(v); if d.state~='running' or d.owner~=ARGV[1] then return 0 end; d.updatedAt=ARGV[3]; redis.call('SET',KEYS[1],cjson.encode(d),'PX',ARGV[2]); return 1";
    private const string CompleteScript = "local v=redis.call('GET',KEYS[1]); if not v then return 0 end; local d=cjson.decode(v); if d.state~='running' or d.owner~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2],'PX',ARGV[3]); return 1";
    private const string UnknownScript = "local v=redis.call('GET',KEYS[1]); if not v then return 0 end; local d=cjson.decode(v); if d.state~='running' or d.owner~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2],'PX',ARGV[3]); return 1";

    public async Task<CharacterMetadataDto> CreateAsync(Subject? subject, int campaignId, CharacterCreateRequest request, CancellationToken cancellationToken)
    {
        var command = await sheets.PrepareCharacterCreationAsync(subject, campaignId, request, cancellationToken);
        var acceptedSubject = await sheets.RequireAdminSubjectAsync(subject, campaignId, cancellationToken);
        cancellationToken.ThrowIfCancellationRequested();
        var fingerprint = Fingerprint(command);
        var key = BuildKey(campaignId, acceptedSubject, command.RequestId);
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
            reserved = await database.StringSetAsync(key, JsonSerializer.Serialize(running, JsonOptions), options.Value.Retention, When.NotExists);
        }
        catch (RedisException)
        {
            throw RedisUnavailable();
        }

        if (!reserved)
            return ExistingResult(await ReadCurrentRecordAsync(database, key), fingerprint, command.RequestId);

        using var leaseCancellation = new CancellationTokenSource();
        var leaseLost = 0;
        var renewal = RenewLeaseAsync(database, key, owner, leaseCancellation.Token, () => Interlocked.Exchange(ref leaseLost, 1));
        var writeStarted = false;
        Guid? resourceId = null;
        try
        {
            async Task EnsureLease(CancellationToken token)
            {
                if (Volatile.Read(ref leaseLost) != 0 ||
                    !await RenewAsync(database, key, owner, token))
                {
                    Interlocked.Exchange(ref leaseLost, 1);
                    throw OperationUnknown(command.RequestId);
                }
                writeStarted = true;
            }

            resourceId = Guid.NewGuid();
            var result = await sheets.PublishCharacterCreationAsync(campaignId, command, resourceId.Value, EnsureLease, cancellationToken);
            using var finalization = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            var completed = OperationRecord.Completed(fingerprint, running.CreatedAt, result);
            if (!await CompleteAsync(database, key, owner, completed, options.Value.Retention, finalization.Token))
                throw OperationUnknown(command.RequestId, resourceId);
            return result;
        }
        catch (Exception exception) when (writeStarted && exception is not DomainException { Code: "publication_outcome_unknown" or "operation_outcome_unknown" })
        {
            await MarkUnknownBestEffortAsync(database, key, owner, fingerprint, running.CreatedAt);
            throw OperationUnknown(command.RequestId, resourceId);
        }
        catch (DomainException exception) when (exception.Code is "publication_outcome_unknown" or "operation_outcome_unknown")
        {
            await MarkUnknownBestEffortAsync(database, key, owner, fingerprint, running.CreatedAt);
            if (exception.Code == "publication_outcome_unknown")
                throw OperationUnknown(command.RequestId, resourceId);
            throw;
        }
        catch (RedisException)
        {
            await MarkUnknownBestEffortAsync(database, key, owner, fingerprint, running.CreatedAt);
            if (writeStarted)
                throw OperationUnknown(command.RequestId, resourceId);
            throw RedisUnavailable();
        }
        finally
        {
            leaseCancellation.Cancel();
            try { await renewal; } catch (OperationCanceledException) { }
        }
    }

    public async Task<CharacterCreationStatusDto> GetStatusAsync(Subject? subject, int campaignId, Guid requestId, CancellationToken cancellationToken)
    {
        var acceptedSubject = await sheets.RequireAdminSubjectAsync(subject, campaignId, cancellationToken);
        var key = BuildKey(campaignId, acceptedSubject, requestId);
        OperationRecord? record;
        try
        {
            record = await ReadCurrentRecordAsync(redis.Value.GetDatabase(), key);
        }
        catch (RedisException)
        {
            throw RedisUnavailable();
        }
        if (record is null)
            throw new DomainException(404, "operation_not_found", "The creation operation was not found.", resourceId: null, requestId: requestId);
        return new CharacterCreationStatusDto(requestId, record.State, record.Result);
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
        (long)await database.ScriptEvaluateAsync(CompleteScript, [key], [owner, JsonSerializer.Serialize(completed, JsonOptions), (long)Math.Ceiling(retention.TotalMilliseconds)]).WaitAsync(cancellationToken) == 1;

    private async Task MarkUnknownBestEffortAsync(IDatabase database, RedisKey key, string owner, string fingerprint, DateTimeOffset createdAt)
    {
        try
        {
            var unknown = OperationRecord.Unknown(fingerprint, createdAt);
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            await database.ScriptEvaluateAsync(UnknownScript, [key], [owner, JsonSerializer.Serialize(unknown, JsonOptions), RetentionMilliseconds])
                .WaitAsync(timeout.Token);
        }
        catch (Exception exception) when (exception is RedisException or OperationCanceledException or TimeoutException) { }
    }

    private static async Task<OperationRecord?> ReadRecordAsync(IDatabase database, RedisKey key)
    {
        var value = await database.StringGetAsync(key);
        return value.IsNull ? null : JsonSerializer.Deserialize<OperationRecord>((string)value!, JsonOptions);
    }

    private static async Task<OperationRecord?> ReadCurrentRecordAsync(IDatabase database, RedisKey key)
    {
        try
        {
            return await ReadRecordAsync(database, key);
        }
        catch (Exception exception) when (exception is RedisException or JsonException)
        {
            throw RedisUnavailable();
        }
    }

    private static CharacterMetadataDto ExistingResult(OperationRecord? record, string fingerprint, Guid requestId)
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

    private string BuildKey(int campaignId, Subject subject, Guid requestId) =>
        $"{options.Value.KeyPrefix}{campaignId}:{subject.Type}:{subject.Id}:characters.create:{requestId:D}";

    private long RetentionMilliseconds => Math.Max(1L, (long)Math.Ceiling(options.Value.Retention.TotalMilliseconds));

    private static string Fingerprint(CharacterCreationCommand command)
    {
        var canonical = JsonSerializer.Serialize(new { command.Name, Importance = (int)command.Importance });
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(canonical)));
    }

    private static DomainException RedisUnavailable() => new(503, "dependency_unavailable", "The operation store is temporarily unavailable.");
    private static DomainException OperationUnknown(Guid requestId, object? resourceId = null) =>
        new(503, "operation_outcome_unknown", "The character creation outcome could not be confirmed.", resourceId, requestId);

    private sealed record OperationRecord(string State, string Fingerprint, string? Owner, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, CharacterMetadataDto? Result)
    {
        public static OperationRecord Running(string fingerprint, string owner)
        {
            var now = DateTimeOffset.UtcNow;
            return new("running", fingerprint, owner, now, now, null);
        }

        public static OperationRecord Completed(string fingerprint, DateTimeOffset createdAt, CharacterMetadataDto result)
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
