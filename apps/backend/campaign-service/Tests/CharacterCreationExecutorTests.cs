using System.Reflection;
using System.Text.Json;
using StackExchange.Redis;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Sheets;

namespace CampaignService.Tests;

public sealed class CharacterCreationExecutorTests
{
    private static readonly Subject Admin = new(SubjectType.Admin, 9);

    [Fact]
    public async Task CharacterCreationCreatesIndependentServerIdentities()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var writesBefore = fixture.Content.WriteCount;
        var dataWritesBefore = fixture.Data.Writes;

        var first = await fixture.Characters.CreateAsync(Admin, 7, new CharacterCreate("Mira", null, Importance.Key), default);
        var second = await fixture.Characters.CreateAsync(Admin, 7, new CharacterCreate("Mira", null, Importance.Key), default);

        Assert.NotEqual(Guid.Empty, first.Metadata.Id);
        Assert.NotEqual(Guid.Empty, second.Metadata.Id);
        Assert.NotEqual(first.Metadata.Id, second.Metadata.Id);
        Assert.Equal(2, fixture.Resources.Characters.Count);
        Assert.Equal(2, fixture.Resources.CharacterCreates);
        Assert.Equal(writesBefore, fixture.Content.WriteCount);
        Assert.Equal(dataWritesBefore, fixture.Data.Writes);
        Assert.Equal(("Mira", Importance.Key), (first.Metadata.Name, first.Metadata.Importance));
        Assert.Equal(("Mira", Importance.Key), (second.Metadata.Name, second.Metadata.Importance));
        Assert.Equal(("Mira", Importance.Key), (fixture.Resources.Characters.Single(x => x.Id == first.Metadata.Id).Name,
            fixture.Resources.Characters.Single(x => x.Id == first.Metadata.Id).Importance));
        Assert.Equal(("Mira", Importance.Key), (fixture.Resources.Characters.Single(x => x.Id == second.Metadata.Id).Name,
            fixture.Resources.Characters.Single(x => x.Id == second.Metadata.Id).Importance));
        Assert.Empty(first.Data.BaseValues);
        Assert.Empty(second.Data.BaseValues);
        Assert.Empty(fixture.Data.Characters);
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
