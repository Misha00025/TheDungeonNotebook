using Microsoft.EntityFrameworkCore;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Materials;
using Tdn.Campaigns.Journal;

namespace Tdn.Campaigns.Persistence;

public sealed class CampaignDbContext(DbContextOptions<CampaignDbContext> options) : DbContext(options)
{
    public DbSet<Campaign> Campaigns => Set<Campaign>();
    public DbSet<CampaignMember> CampaignMembers => Set<CampaignMember>();
    public DbSet<TemplateMetadata> TemplateMetadata => Set<TemplateMetadata>();
    public DbSet<CharacterMetadata> CharacterMetadata => Set<CharacterMetadata>();
    public DbSet<BestiaryCreature> BestiaryCreatures => Set<BestiaryCreature>();
    public DbSet<CharacterAssignment> CharacterAssignments => Set<CharacterAssignment>();
    public DbSet<FormulaMetadata> FormulaMetadata => Set<FormulaMetadata>();
    public DbSet<ViewMetadata> ViewMetadata => Set<ViewMetadata>();
    public DbSet<CatalogEntry<ItemCatalog>> ItemDefinitions => Set<CatalogEntry<ItemCatalog>>();
    public DbSet<CatalogEntry<SkillCatalog>> SkillDefinitions => Set<CatalogEntry<SkillCatalog>>();
    public DbSet<CharacterCatalogEntry<ItemCatalog>> CharacterItems => Set<CharacterCatalogEntry<ItemCatalog>>();
    public DbSet<CharacterCatalogEntry<SkillCatalog>> CharacterSkills => Set<CharacterCatalogEntry<SkillCatalog>>();
    public DbSet<BestiaryCatalogChoice<ItemCatalog>> BestiaryItems => Set<BestiaryCatalogChoice<ItemCatalog>>();
    public DbSet<BestiaryCatalogChoice<SkillCatalog>> BestiarySkills => Set<BestiaryCatalogChoice<SkillCatalog>>();
    public DbSet<WorldMaterial> WorldMaterials => Set<WorldMaterial>();
    public DbSet<SystemMaterial> SystemMaterials => Set<SystemMaterial>();
    public DbSet<JournalRecord> JournalRecords => Set<JournalRecord>();
    public DbSet<JournalParticipant> JournalParticipants => Set<JournalParticipant>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var campaign = modelBuilder.Entity<Campaign>();
        campaign.ToTable("Campaign");
        campaign.HasKey(x => x.Id);
        campaign.Property(x => x.Id).ValueGeneratedOnAdd();
        campaign.Property(x => x.Name).IsRequired().HasColumnType("longtext");

        var member = modelBuilder.Entity<CampaignMember>();
        member.ToTable("CampaignMember");
        member.HasKey(x => new { x.CampaignId, x.UserId });
        member.Property(x => x.IsAdmin).IsRequired();
        member.HasIndex(x => x.UserId);
        member.HasOne<Campaign>().WithMany().HasForeignKey(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("FK_CampaignMember_Campaign_CampaignId");

        var template = modelBuilder.Entity<TemplateMetadata>();
        template.ToTable("CampaignTemplates", table => table.HasCheckConstraint("CK_CampaignTemplates_MetadataRevision", "MetadataRevision >= 1"));
        template.HasKey(x => x.CampaignId);
        template.Property(x => x.CampaignId).ValueGeneratedNever();
        template.Property(x => x.Name).IsRequired().HasColumnType("longtext");
        template.Property(x => x.MetadataRevision).IsRequired().IsConcurrencyToken();
        template.HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("FK_CampaignTemplates_Campaign_CampaignId");

        var character = modelBuilder.Entity<CharacterMetadata>();
        character.ToTable("CharacterMetadata", table => table.HasCheckConstraint("CK_CharacterMetadata_MetadataRevision", "MetadataRevision >= 1"));
        character.HasKey(x => x.Id);
        character.HasAlternateKey(x => new { x.CampaignId, x.Id });
        character.Property(x => x.Name).IsRequired().HasColumnType("longtext");
        character.Property(x => x.Importance).IsRequired();
        character.Property(x => x.MetadataRevision).IsRequired().IsConcurrencyToken();
        character.HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("FK_CharacterMetadata_Campaign_CampaignId");

        var creature = modelBuilder.Entity<BestiaryCreature>();
        creature.ToTable("BestiaryCreatures", table => table.HasCheckConstraint("CK_BestiaryCreatures_MetadataRevision", "MetadataRevision >= 1"));
        creature.HasKey(x => x.Id);
        creature.HasAlternateKey(x => new { x.CampaignId, x.Id });
        creature.Property(x => x.Id).ValueGeneratedNever();
        creature.Property(x => x.Name).IsRequired().HasColumnType("longtext");
        creature.Property(x => x.MetadataRevision).IsRequired().IsConcurrencyToken();
        creature.HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("FK_BestiaryCreatures_Campaign_CampaignId");

        var assignment = modelBuilder.Entity<CharacterAssignment>();
        assignment.ToTable("CharacterAssignments", table => table.HasCheckConstraint("CK_CharacterAssignments_MetadataRevision", "MetadataRevision >= 1"));
        assignment.HasKey(x => new { x.CampaignId, x.CharacterId, x.UserId });
        assignment.Property(x => x.CanWrite).IsRequired();
        assignment.Property(x => x.MetadataRevision).IsRequired().IsConcurrencyToken();
        assignment.HasOne(x => x.Character).WithMany().HasForeignKey(x => new { x.CampaignId, x.CharacterId }).HasPrincipalKey(x => new { x.CampaignId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        assignment.HasOne(x => x.CampaignMember).WithMany()
            .HasForeignKey(x => new { x.CampaignId, x.UserId })
            .HasPrincipalKey(x => new { x.CampaignId, x.UserId })
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("FK_CharacterAssignments_CampaignMember_CampaignId_UserId");

        var formula = modelBuilder.Entity<FormulaMetadata>();
        formula.ToTable("FormulaMetadata", table => table.HasCheckConstraint("CK_FormulaMetadata_MetadataRevision", "MetadataRevision >= 1"));
        formula.HasKey(x => x.Id);
        formula.HasAlternateKey(x => new { x.CampaignId, x.Id });
        formula.Property(x => x.Name).IsRequired().HasColumnType("longtext");
        formula.Property(x => x.MetadataRevision).IsRequired().IsConcurrencyToken();
        formula.HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("FK_FormulaMetadata_Campaign_CampaignId");

        var view = modelBuilder.Entity<ViewMetadata>();
        view.ToTable("ViewMetadata", table => table.HasCheckConstraint("CK_ViewMetadata_MetadataRevision", "MetadataRevision >= 1"));
        view.HasKey(x => x.Id);
        view.HasAlternateKey(x => new { x.CampaignId, x.Id });
        view.Property(x => x.Name).IsRequired().HasColumnType("longtext");
        view.Property(x => x.MetadataRevision).IsRequired().IsConcurrencyToken();
        view.HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("FK_ViewMetadata_Campaign_CampaignId");

        ConfigureCatalog<ItemCatalog>(modelBuilder);
        ConfigureCatalog<SkillCatalog>(modelBuilder);
        ConfigureBestiaryChoice<ItemCatalog>(modelBuilder);
        ConfigureBestiaryChoice<SkillCatalog>(modelBuilder);
        modelBuilder.Ignore<Material>();
        ConfigureMaterial<WorldMaterial>(modelBuilder, "WorldMaterial");
        ConfigureMaterial<SystemMaterial>(modelBuilder, "SystemMaterial");

        var journal = modelBuilder.Entity<JournalRecord>();
        journal.ToTable("JournalRecord", table =>
        {
            table.HasCheckConstraint(
                "CK_JournalRecord_Deadline",
                "((DeadlineYear IS NULL AND DeadlineMonth IS NULL AND DeadlineDay IS NULL) OR (DeadlineYear IS NOT NULL AND DeadlineMonth IS NOT NULL AND DeadlineDay IS NOT NULL)) AND NOT (DeadlineYear IS NOT NULL AND HistoricalDeadline IS NOT NULL)");
        });
        journal.HasKey(x => x.Id);
        journal.HasAlternateKey(x => new { x.CampaignId, x.Id });
        journal.Property(x => x.Id).ValueGeneratedNever();
        journal.Property(x => x.Kind).IsRequired();
        journal.Property(x => x.Title).IsRequired().HasColumnType("longtext");
        journal.Property(x => x.AuthorId).IsRequired(false);
        journal.Property(x => x.Closed).IsRequired();
        journal.Property(x => x.DeadlineYear).IsRequired(false);
        journal.Property(x => x.DeadlineMonth).IsRequired(false);
        journal.Property(x => x.DeadlineDay).IsRequired(false);
        journal.Property(x => x.HistoricalDeadline).IsRequired(false).HasColumnType("longtext");
        journal.HasIndex(x => new { x.CampaignId, x.Kind, x.Closed });
        journal.HasIndex(x => new { x.CampaignId, x.DeadlineYear, x.DeadlineMonth });
        journal.HasOne<Campaign>().WithMany().HasForeignKey(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("FK_JournalRecord_Campaign_CampaignId");

        var participant = modelBuilder.Entity<JournalParticipant>();
        participant.ToTable("JournalParticipant", table =>
            table.HasCheckConstraint(
                "CK_JournalParticipant_Identity",
                "(CharacterId IS NULL AND Name IS NOT NULL AND Name <> '') OR (CharacterId IS NOT NULL AND Name IS NULL)"));
        participant.HasKey(x => new { x.CampaignId, x.RecordId, x.Side, x.Position });
        participant.Property(x => x.CampaignId).IsRequired();
        participant.Property(x => x.RecordId).IsRequired();
        participant.Property(x => x.Side).IsRequired();
        participant.Property(x => x.Position).IsRequired();
        participant.Property(x => x.CharacterId).IsRequired(false);
        participant.Property(x => x.Name).IsRequired(false).HasColumnType("longtext");
        participant.HasIndex(x => new { x.CampaignId, x.CharacterId, x.RecordId });
        participant.HasOne<JournalRecord>().WithMany()
            .HasForeignKey(x => new { x.CampaignId, x.RecordId })
            .HasPrincipalKey(x => new { x.CampaignId, x.Id })
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("FK_JournalParticipant_JournalRecord_CampaignId_RecordId");
        participant.HasOne<CharacterMetadata>().WithMany()
            .HasForeignKey(x => new { x.CampaignId, x.CharacterId })
            .HasPrincipalKey(x => new { x.CampaignId, x.Id })
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("FK_JournalParticipant_CharacterMetadata_CampaignId_CharacterId");
    }

    private static void ConfigureCatalog<TCatalog>(ModelBuilder modelBuilder) where TCatalog : ICatalogType
    {
        var catalog = modelBuilder.Entity<CatalogEntry<TCatalog>>();
        catalog.ToTable(TCatalog.DefinitionsTable, table => table.HasCheckConstraint($"CK_{TCatalog.DefinitionsTable}_MetadataRevision", "MetadataRevision >= 1"));
        catalog.HasKey(x => x.Id);
        catalog.HasAlternateKey(x => new { x.CampaignId, x.Id });
        catalog.Property(x => x.Id).ValueGeneratedNever();
        catalog.Property(x => x.Name).IsRequired().HasColumnType("longtext");
        catalog.Property(x => x.CreatorUserId).IsRequired(false);
        catalog.Property(x => x.IsHidden).IsRequired();
        catalog.Property(x => x.QuantityUnit).IsRequired(false);
        catalog.Property(x => x.AllowNegative).IsRequired();
        catalog.Property(x => x.MetadataRevision).IsRequired().IsConcurrencyToken();
        catalog.HasIndex(x => x.CampaignId);
        catalog.HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName($"FK_{TCatalog.DefinitionsTable}_Campaign_CampaignId");

        var characterEntry = modelBuilder.Entity<CharacterCatalogEntry<TCatalog>>();
        characterEntry.ToTable(TCatalog.CharacterEntriesTable, table => table.HasCheckConstraint($"CK_{TCatalog.CharacterEntriesTable}_MetadataRevision", "MetadataRevision >= 1"));
        characterEntry.HasKey(x => x.Id);
        characterEntry.Property(x => x.Id).ValueGeneratedNever();
        characterEntry.Property(x => x.CampaignId).IsRequired();
        characterEntry.Property(x => x.CharacterId).IsRequired();
        characterEntry.Property(x => x.CatalogEntryId).IsRequired();
        characterEntry.Property(x => x.Quantity).HasColumnType("decimal(65,28)").IsRequired(false);
        characterEntry.Property(x => x.MetadataRevision).IsRequired().IsConcurrencyToken();
        characterEntry.HasIndex(x => new { x.CampaignId, x.CharacterId, x.CatalogEntryId });
        characterEntry.HasIndex(x => new { x.CampaignId, x.CatalogEntryId });
        characterEntry.HasOne(x => x.Character).WithMany().HasForeignKey(x => new { x.CampaignId, x.CharacterId }).HasPrincipalKey(x => new { x.CampaignId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        characterEntry.HasOne(x => x.CatalogEntry).WithMany().HasForeignKey(x => new { x.CampaignId, x.CatalogEntryId }).HasPrincipalKey(x => new { x.CampaignId, x.Id }).OnDelete(DeleteBehavior.Restrict);

    }

    private static void ConfigureBestiaryChoice<TCatalog>(ModelBuilder modelBuilder) where TCatalog : ICatalogType
    {
        var choice = modelBuilder.Entity<BestiaryCatalogChoice<TCatalog>>();
        var table = typeof(TCatalog) == typeof(ItemCatalog) ? "BestiaryItemChoices" : "BestiarySkillChoices";
        choice.ToTable(table, t => t.HasCheckConstraint($"CK_{table}_MetadataRevision", "MetadataRevision >= 1"));
        choice.HasKey(x => x.Id);
        choice.Property(x => x.Id).ValueGeneratedNever();
        if (TCatalog.HasQuantity) choice.Property(x => x.Quantity).HasColumnType("decimal(65,28)");
        else choice.Ignore(x => x.Quantity);
        choice.Property(x => x.Chance).HasColumnType("double");
        choice.Property(x => x.MetadataRevision).IsRequired().IsConcurrencyToken();
        choice.HasIndex(x => new { x.CampaignId, x.CreatureId });
        choice.HasIndex(x => new { x.CampaignId, x.CatalogEntryId });
        choice.HasOne(x => x.Creature).WithMany().HasForeignKey(x => new { x.CampaignId, x.CreatureId }).HasPrincipalKey(x => new { x.CampaignId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        choice.HasOne(x => x.CatalogEntry).WithMany().HasForeignKey(x => new { x.CampaignId, x.CatalogEntryId }).HasPrincipalKey(x => new { x.CampaignId, x.Id }).OnDelete(DeleteBehavior.Restrict);
    }

    private static void ConfigureMaterial<T>(ModelBuilder modelBuilder, string tableName) where T : Material
    {
        var material = modelBuilder.Entity<T>();
        material.HasBaseType((Type?)null);
        material.ToTable(tableName);
        material.HasKey(x => x.Id);
        material.Property(x => x.Id).HasColumnType("char(36)").ValueGeneratedNever();
        material.Property(x => x.CampaignId).IsRequired();
        material.Property(x => x.Title).IsRequired().HasColumnType("longtext");
        material.Property(x => x.Description).IsRequired().HasColumnType("longtext");
        material.Property(x => x.TypeKey).IsRequired(false).HasColumnType("longtext");
        var tags = material.Property(x => x.Tags)
            .IsRequired()
            .HasColumnType("json")
            .HasConversion<string>(
                value => System.Text.Json.JsonSerializer.Serialize(
                    value,
                    System.Text.Json.JsonSerializerOptions.Default),
                value => DeserializeMaterialTags(value));
        tags.Metadata.SetValueComparer(new Microsoft.EntityFrameworkCore.ChangeTracking.ValueComparer<string[]>(
            (left, right) => left == right || left != null && right != null && left.SequenceEqual(right),
            value => value.Aggregate(0, (hash, tag) => HashCode.Combine(hash, tag.GetHashCode(StringComparison.Ordinal))),
            value => value.ToArray()));
        material.Property(x => x.IsPublic).IsRequired().HasColumnType("tinyint(1)").HasDefaultValue(false);
        material.HasIndex(x => new { x.CampaignId, x.IsPublic })
            .HasDatabaseName($"IX_{tableName}_CampaignId_IsPublic");
        material.HasOne<Campaign>().WithMany().HasForeignKey(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName($"FK_{tableName}_Campaign_CampaignId");
    }

    private static string[] DeserializeMaterialTags(string value)
    {
        var tags = System.Text.Json.JsonSerializer.Deserialize<string[]>(
            value,
            System.Text.Json.JsonSerializerOptions.Default);
        if (tags is null || tags.Any(string.IsNullOrEmpty))
            throw new InvalidOperationException("Stored material tags must be an array of non-empty strings.");
        return tags;
    }
}
