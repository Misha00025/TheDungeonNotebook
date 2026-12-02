using System.Reflection;
using System.Text.Json;
using Microsoft.Extensions.Options;
using StackExchange.Redis;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Configuration;
using Tdn.Campaigns.Sheets;

namespace CampaignService.Tests;

public sealed class CharacterCreationExecutorTests
{
    private static readonly Subject Admin = new(SubjectType.Admin, 9);

    [Fact]
    public async Task CompletedCharacterCreationReturnsSameServerIdAfterRetryAndStatusRead()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var redis = new MemoryRedis();
        var executor = new CharacterCreationExecutor(
            new Lazy<IConnectionMultiplexer>(() => redis.Multiplexer),
            Options.Create(new CharacterCreationOptions
            {
                ConnectionString = "unused",
                KeyPrefix = "test:",
                Retention = TimeSpan.FromMinutes(5)
            }),
            fixture.Sheets);
        var requestId = Guid.NewGuid();
        var request = new CharacterCreateRequest { RequestId = requestId, Name = "Mira", Importance = Importance.Key };
        var writesBefore = fixture.Content.WriteCount;

        await executor.CreateAsync(Admin, 7, request, default);
        var retry = await executor.CreateAsync(Admin, 7, request, default);
        var status = await executor.GetStatusAsync(Admin, 7, requestId, default);

        Assert.NotEqual(requestId, retry.Id);
        Assert.Equal(retry, status.Result);
        Assert.Equal(requestId, status.RequestId);
        Assert.Equal("completed", status.State);
        Assert.Single(fixture.Resources.Characters);
        Assert.Equal(1, fixture.Resources.CharacterCreates);
        Assert.Equal(1, fixture.Content.CreateCount);
        Assert.Equal(writesBefore + 1, fixture.Content.WriteCount);
        var storedCharacter = Assert.Single(fixture.Resources.Characters);
        var storedSheet = fixture.Content.GetData<CharacterSheet>("characterSheets", 7, storedCharacter.Id);
        Assert.Equal(retry.Id, storedCharacter.Id);
        Assert.Equal("Mira", storedCharacter.Name);
        Assert.Empty(storedSheet.BaseValues);
    }

    public sealed class MemoryRedis
    {
        private readonly Dictionary<string, string> _values = new(StringComparer.Ordinal);
        private readonly object _gate = new();

        public MemoryRedis()
        {
            var database = DispatchProxy.Create<IDatabase, MemoryDatabaseProxy>();
            ((MemoryDatabaseProxy)(object)database).Owner = this;
            var multiplexer = DispatchProxy.Create<IConnectionMultiplexer, MemoryMultiplexerProxy>();
            ((MemoryMultiplexerProxy)(object)multiplexer).Database = database;
            Multiplexer = multiplexer;
        }

        public IConnectionMultiplexer Multiplexer { get; }

        public bool Set(string key, string value, When when)
        {
            lock (_gate)
            {
                if (when == When.NotExists && _values.ContainsKey(key))
                    return false;
                _values[key] = value;
                return true;
            }
        }

        public RedisValue Get(string key)
        {
            lock (_gate)
                return _values.TryGetValue(key, out var value) ? value : RedisValue.Null;
        }

        public long Evaluate(string script, RedisKey key, RedisValue[] values)
        {
            lock (_gate)
            {
                var name = key.ToString();
                if (!_values.TryGetValue(name, out var current))
                    return 0;
                using var currentJson = JsonDocument.Parse(current);
                var root = currentJson.RootElement;
                if (root.GetProperty("state").GetString() != "running" ||
                    root.GetProperty("owner").GetString() != values[0].ToString())
                    return 0;

                if (!script.Contains("d.updatedAt", StringComparison.Ordinal))
                {
                    _values[name] = values[1].ToString();
                }
                return 1;
            }
        }
    }

    public class MemoryMultiplexerProxy : DispatchProxy
    {
        public IDatabase Database { get; set; } = null!;

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args) =>
            targetMethod?.Name == nameof(IConnectionMultiplexer.GetDatabase)
                ? Database
                : throw new NotSupportedException(targetMethod?.Name);
    }

    public class MemoryDatabaseProxy : DispatchProxy
    {
        public MemoryRedis Owner { get; set; } = null!;

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
        {
            var parameters = args ?? [];
            return targetMethod?.Name switch
            {
                nameof(IDatabase.StringSetAsync) => Task.FromResult(Owner.Set(
                    parameters[0]!.ToString()!,
                    parameters[1]!.ToString()!,
                    (When)parameters[3]!)),
                nameof(IDatabase.StringGetAsync) => Task.FromResult(Owner.Get(parameters[0]!.ToString()!)),
                nameof(IDatabase.ScriptEvaluateAsync) => Task.FromResult(RedisResult.Create(
                    (RedisValue)Owner.Evaluate(
                        parameters[0]!.ToString()!,
                        ((RedisKey[])parameters[1]!).Single(),
                        (RedisValue[])parameters[2]!))),
                _ => throw new NotSupportedException(targetMethod?.Name)
            };
        }
    }
}
