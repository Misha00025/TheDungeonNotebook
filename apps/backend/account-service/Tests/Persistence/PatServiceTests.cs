using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Tdn.Accounts.Persistence;
using Tdn.Accounts.Security;
using Xunit;

namespace Tdn.Accounts.Tests.Persistence;

public sealed class PatServiceTests
{
    [Fact]
    public async Task Pat_lifecycle_persists_scoped_permissions_and_revocation()
    {
        await using var connection = Open();
        var options = new DbContextOptionsBuilder<AccountsDbContext>()
            .UseSqlite(connection)
            .ReplaceService<IModelCustomizer, PatSqliteModelCustomizer>()
            .Options;
        int accountId;
        await using (var db = new AccountsDbContext(options))
        {
            await db.Database.EnsureCreatedAsync();
            var account = new Account();
            db.Accounts.Add(account);
            await db.SaveChangesAsync();
            accountId = account.Id;
        }

        var initialPermissions = new[] { "world.read", "world.update", "characters.read" };
        var first = await ExecuteAsync(options, service => service.CreateAsync(accountId, "  first key  ", 71, initialPermissions, default));
        var second = await ExecuteAsync(options, service => service.CreateAsync(accountId, "second key", 71, initialPermissions, default));
        Assert.Equal("first key", first.Name);
        Assert.Equal("second key", second.Name);
        Assert.NotEqual(first.Token, second.Token);

        var listed = await ExecuteAsync(options, service => service.ListAsync(accountId, default));
        Assert.Equal(2, listed.Count);
        Assert.Contains(listed, item => item.Id == first.Id && item.Name == "first key" && item.CampaignId == 71 && item.Permissions.SequenceEqual(initialPermissions));
        Assert.Contains(listed, item => item.Id == second.Id && item.Name == "second key" && item.CampaignId == 71 && item.Permissions.SequenceEqual(initialPermissions));
        var serializedList = JsonSerializer.Serialize(listed);
        Assert.False(serializedList.Contains(first.Token, StringComparison.Ordinal));
        Assert.False(serializedList.Contains(second.Token, StringComparison.Ordinal));
        Assert.DoesNotContain("secretHash", serializedList, StringComparison.OrdinalIgnoreCase);

        await using (var db = new AccountsDbContext(options))
        {
            var stored = await db.PersonalAccessTokens.AsNoTracking().OrderBy(x => x.Name).ToListAsync();
            Assert.Equal(2, stored.Count);
            Assert.All(stored, pat =>
            {
                Assert.NotEqual(first.Token, pat.SecretHash);
                Assert.Equal(64, pat.SecretHash.Length);
                Assert.All(pat.SecretHash, c => Assert.True(c is >= '0' and <= '9' or >= 'a' and <= 'f'));
            });
        }

        var initialValidation = await ExecuteAsync(options, service => service.ValidateAsync(first.Token, default));
        AssertValidation(initialValidation, true, accountId, 71, initialPermissions);
        var secondValidation = await ExecuteAsync(options, service => service.ValidateAsync(second.Token, default));
        AssertValidation(secondValidation, true, accountId, 71, initialPermissions);

        Assert.True(await ExecuteAsync(options, service => service.ReplacePermissionsAsync(accountId, first.Id, ["world.read"], default)));
        var reducedValidation = await ExecuteAsync(options, service => service.ValidateAsync(first.Token, default));
        AssertValidation(reducedValidation, true, accountId, 71, ["world.read"]);

        Assert.True(await ExecuteAsync(options, service => service.ReplacePermissionsAsync(accountId, first.Id, initialPermissions, default)));
        var restoredValidation = await ExecuteAsync(options, service => service.ValidateAsync(first.Token, default));
        AssertValidation(restoredValidation, true, accountId, 71, initialPermissions);

        await ExecuteAsync(options, async service =>
        {
            await service.RevokeAsync(accountId, first.Id, default);
            return true;
        });
        AssertValidation(await ExecuteAsync(options, service => service.ValidateAsync(first.Token, default)), false, null, null, null);
        AssertValidation(await ExecuteAsync(options, service => service.ValidateAsync(second.Token, default)), true, accountId, 71, initialPermissions);
    }

    private static void AssertValidation(PatValidation actual, bool valid, int? accountId, int? campaignId, string[]? permissions)
    {
        Assert.Equal(valid, actual.Valid);
        Assert.Equal(accountId, actual.AccountId);
        Assert.Equal(campaignId, actual.CampaignId);
        Assert.Equal(permissions, actual.Permissions);
    }

    private static async Task<T> ExecuteAsync<T>(DbContextOptions<AccountsDbContext> options, Func<PatService, Task<T>> action)
    {
        await using var db = new AccountsDbContext(options);
        return await action(new PatService(db, TimeProvider.System));
    }

    private static SqliteConnection Open()
    {
        var connection = new SqliteConnection("Data Source=:memory:");
        connection.Open();
        connection.CreateCollation("utf8mb4_0900_bin", (left, right) => string.CompareOrdinal(left, right));
        connection.CreateCollation("ascii_bin", (left, right) => string.CompareOrdinal(left, right));
        return connection;
    }

    public sealed class PatSqliteModelCustomizer(ModelCustomizerDependencies dependencies) : ModelCustomizer(dependencies)
    {
        public override void Customize(ModelBuilder modelBuilder, DbContext context)
        {
            base.Customize(modelBuilder, context);
            modelBuilder.Entity<PersonalAccessToken>()
                .Property(x => x.CreatedAt)
                .HasConversion(value => value.UtcDateTime.Ticks, value => new DateTimeOffset(value, TimeSpan.Zero));
        }
    }
}
