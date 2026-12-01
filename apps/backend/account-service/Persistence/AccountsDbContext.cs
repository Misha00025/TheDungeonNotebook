using Microsoft.EntityFrameworkCore;

namespace Tdn.Accounts.Persistence;

public sealed class AccountsDbContext(DbContextOptions<AccountsDbContext> options) : DbContext(options)
{
    public DbSet<Account> Accounts => Set<Account>();
    public DbSet<ExternalIdentity> ExternalIdentities => Set<ExternalIdentity>();
    public DbSet<PersonalAccessToken> PersonalAccessTokens => Set<PersonalAccessToken>();
    protected override void OnModelCreating(ModelBuilder model)
    {
        model.HasCharSet("utf8mb4");
        model.Entity<Account>(e => { e.ToTable("accounts"); e.HasKey(x => x.Id); e.Property(x => x.Id).HasColumnName("Id").ValueGeneratedOnAdd(); });
        model.Entity<ExternalIdentity>(e =>
        {
            e.ToTable("external_identities"); e.HasKey(x => x.Id); e.Property(x => x.Id).ValueGeneratedOnAdd();
            e.Property(x => x.Issuer).HasMaxLength(512).IsRequired().UseCollation("utf8mb4_0900_bin").HasCharSet("utf8mb4");
            e.Property(x => x.Subject).HasMaxLength(255).IsRequired().UseCollation("utf8mb4_0900_bin").HasCharSet("utf8mb4");
            e.HasIndex(x => new { x.Issuer, x.Subject }).IsUnique(); e.HasIndex(x => x.AccountId);
            e.HasOne(x => x.Account).WithMany(x => x.ExternalIdentities).HasForeignKey(x => x.AccountId).OnDelete(DeleteBehavior.Cascade);
        });
        model.Entity<PersonalAccessToken>(e =>
        {
            e.ToTable("personal_access_tokens"); e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnType("char(36)").IsRequired();
            e.Property(x => x.Name).IsRequired();
            e.Property(x => x.CreatedAt).IsRequired();
            e.Property(x => x.SecretHash).HasColumnType("char(64)").HasMaxLength(64).IsRequired().UseCollation("ascii_bin").HasCharSet("ascii");
            e.Property(x => x.Permissions).HasColumnType("json").HasConversion(
                v => System.Text.Json.JsonSerializer.Serialize(v, (System.Text.Json.JsonSerializerOptions?)null),
                v => System.Text.Json.JsonSerializer.Deserialize<string[]>(v, (System.Text.Json.JsonSerializerOptions?)null) ?? Array.Empty<string>())
                .Metadata.SetValueComparer(new Microsoft.EntityFrameworkCore.ChangeTracking.ValueComparer<string[]>(
                    (a, b) => a != null && b != null && a.SequenceEqual(b),
                    v => v.Aggregate(0, (hash, item) => HashCode.Combine(hash, item.GetHashCode())),
                    v => v.ToArray()));
            e.HasIndex(x => x.SecretHash).IsUnique();
            e.HasIndex(x => x.AccountId);
            e.HasOne(x => x.Account).WithMany().HasForeignKey(x => x.AccountId).OnDelete(DeleteBehavior.Cascade);
        });
    }
}
