using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Pomelo.EntityFrameworkCore.MySql.Metadata;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Journal;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.WorldContent;

namespace Tdn.Campaigns.Persistence.Migrations;

[DbContext(typeof(CampaignDbContext))]
public sealed class CampaignDbContextModelSnapshot : ModelSnapshot
{
    protected override void BuildModel(ModelBuilder modelBuilder)
        => BuildFrozenModel(modelBuilder);

    internal static void BuildFrozenModel(ModelBuilder modelBuilder)
    {
        modelBuilder.HasAnnotation("ProductVersion", "9.0.11")
            .HasAnnotation("Relational:MaxIdentifierLength", 64);

        modelBuilder.Entity<Campaign>(entity =>
        {
            entity.Property(x => x.Id).ValueGeneratedOnAdd().HasColumnType("int")
                .HasAnnotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn);
            entity.Property(x => x.Name).IsRequired().HasColumnType("longtext");
            entity.HasKey(x => x.Id);
            entity.ToTable("Campaign");
        });

        modelBuilder.Entity<CampaignMember>(entity =>
        {
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.UserId).HasColumnType("int");
            entity.Property(x => x.IsAdmin).HasColumnType("tinyint(1)");
            entity.HasKey(x => new { x.CampaignId, x.UserId });
            entity.HasIndex(x => x.UserId);
            entity.ToTable("CampaignMember");
            entity.HasOne<Campaign>().WithMany().HasForeignKey(x => x.CampaignId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_CampaignMember_Campaign_CampaignId");
        });

        modelBuilder.Entity<TemplateMetadata>(entity =>
        {
            entity.Property(x => x.CampaignId).ValueGeneratedNever().HasColumnType("int");
            entity.Property(x => x.Name).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey(x => x.CampaignId);
            entity.ToTable("CampaignTemplates", table =>
                table.HasCheckConstraint("CK_CampaignTemplates_MetadataRevision", "MetadataRevision >= 1"));
            entity.HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_CampaignTemplates_Campaign_CampaignId");
        });

        modelBuilder.Entity<CharacterMetadata>(entity =>
        {
            entity.Property(x => x.Id).ValueGeneratedOnAdd().HasColumnType("char(36)");
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.Name).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.Importance).HasColumnType("int");
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey(x => x.Id);
            entity.HasAlternateKey(x => new { x.CampaignId, x.Id });
            entity.ToTable("CharacterMetadata", table =>
                table.HasCheckConstraint("CK_CharacterMetadata_MetadataRevision", "MetadataRevision >= 1"));
            entity.HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_CharacterMetadata_Campaign_CampaignId");
        });

        modelBuilder.Entity<BestiaryCreature>(entity =>
        {
            entity.Property(x => x.Id).ValueGeneratedNever().HasColumnType("char(36)");
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.Name).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey(x => x.Id);
            entity.HasAlternateKey(x => new { x.CampaignId, x.Id });
            entity.ToTable("BestiaryCreatures", table =>
                table.HasCheckConstraint("CK_BestiaryCreatures_MetadataRevision", "MetadataRevision >= 1"));
            entity.HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_BestiaryCreatures_Campaign_CampaignId");
        });

        modelBuilder.Entity<CharacterAssignment>(entity =>
        {
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.CharacterId).HasColumnType("char(36)");
            entity.Property(x => x.UserId).HasColumnType("int");
            entity.Property(x => x.CanWrite).HasColumnType("tinyint(1)");
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey(x => new { x.CampaignId, x.CharacterId, x.UserId });
            entity.HasIndex(x => new { x.CampaignId, x.UserId });
            entity.ToTable("CharacterAssignments", table =>
                table.HasCheckConstraint("CK_CharacterAssignments_MetadataRevision", "MetadataRevision >= 1"));
            entity.HasOne(x => x.Character).WithMany()
                .HasForeignKey(x => new { x.CampaignId, x.CharacterId })
                .HasPrincipalKey(x => new { x.CampaignId, x.Id })
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(x => x.CampaignMember).WithMany()
                .HasForeignKey(x => new { x.CampaignId, x.UserId })
                .HasPrincipalKey(x => new { x.CampaignId, x.UserId })
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_CharacterAssignments_CampaignMember_CampaignId_UserId");
        });

        modelBuilder.Entity<FormulaMetadata>(entity =>
        {
            entity.Property(x => x.Id).ValueGeneratedOnAdd().HasColumnType("char(36)");
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.Name).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey(x => x.Id);
            entity.HasAlternateKey(x => new { x.CampaignId, x.Id });
            entity.ToTable("FormulaMetadata", table =>
                table.HasCheckConstraint("CK_FormulaMetadata_MetadataRevision", "MetadataRevision >= 1"));
            entity.HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_FormulaMetadata_Campaign_CampaignId");
        });

        modelBuilder.Entity<ViewMetadata>(entity =>
        {
            entity.Property(x => x.Id).ValueGeneratedOnAdd().HasColumnType("char(36)");
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.Name).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey(x => x.Id);
            entity.HasAlternateKey(x => new { x.CampaignId, x.Id });
            entity.ToTable("ViewMetadata", table =>
                table.HasCheckConstraint("CK_ViewMetadata_MetadataRevision", "MetadataRevision >= 1"));
            entity.HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_ViewMetadata_Campaign_CampaignId");
        });

        ConfigureCatalog<ItemCatalog>(modelBuilder, "ItemDefinitions", "CharacterItems");
        ConfigureCatalog<SkillCatalog>(modelBuilder, "SkillDefinitions", "CharacterSkills");

        ConfigureBestiaryChoice<ItemCatalog>(modelBuilder, "BestiaryItemChoices", includeQuantity: true);
        ConfigureBestiaryChoice<SkillCatalog>(modelBuilder, "BestiarySkillChoices", includeQuantity: false);

        modelBuilder.Entity<WorldMaterial>(entity =>
        {
            entity.Property(x => x.Id).ValueGeneratedNever().HasColumnType("char(36)");
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.Kind).IsRequired().HasColumnType("varchar(32)");
            entity.Property(x => x.Scope).IsRequired().ValueGeneratedOnAdd()
                .HasColumnType("varchar(32)").HasDefaultValue("world");
            entity.Property(x => x.Title).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.Description).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.Tags).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.IsPublished).IsRequired().ValueGeneratedOnAdd()
                .HasColumnType("tinyint(1)").HasDefaultValue(false);
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey(x => x.Id);
            entity.HasAlternateKey(x => new { x.CampaignId, x.Id });
            entity.HasIndex(x => new { x.CampaignId, x.Scope, x.Kind });
            entity.ToTable("WorldMaterials", table =>
                table.HasCheckConstraint("CK_WorldMaterials_MetadataRevision", "MetadataRevision >= 1"));
            entity.HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_WorldMaterials_Campaign_CampaignId");
        });

        modelBuilder.Entity<JournalRecord>(entity =>
        {
            entity.Property(x => x.Id).ValueGeneratedNever().HasColumnType("char(36)");
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.AuthorType).HasColumnType("int");
            entity.Property(x => x.AuthorId).HasColumnType("int");
            entity.Property(x => x.Kind).HasColumnType("int");
            entity.Property(x => x.Title).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.Closed).HasColumnType("tinyint(1)");
            entity.Property(x => x.DeadlineYear).IsRequired(false).HasColumnType("int");
            entity.Property(x => x.DeadlineMonth).IsRequired(false).HasColumnType("int");
            entity.Property(x => x.DeadlineDay).IsRequired(false).HasColumnType("int");
            entity.Property(x => x.HistoricalDeadline).IsRequired(false).HasColumnType("longtext");
            entity.HasKey(x => x.Id);
            entity.HasAlternateKey(x => new { x.CampaignId, x.Id });
            entity.HasIndex(x => new { x.CampaignId, x.Kind, x.Closed });
            entity.HasIndex(x => new { x.CampaignId, x.DeadlineYear, x.DeadlineMonth });
            entity.ToTable("JournalRecord", table =>
                table.HasCheckConstraint(
                    "CK_JournalRecord_Deadline",
                    "((DeadlineYear IS NULL AND DeadlineMonth IS NULL AND DeadlineDay IS NULL) OR (DeadlineYear IS NOT NULL AND DeadlineMonth IS NOT NULL AND DeadlineDay IS NOT NULL)) AND NOT (DeadlineYear IS NOT NULL AND HistoricalDeadline IS NOT NULL)"));
            entity.HasOne<Campaign>().WithMany().HasForeignKey(x => x.CampaignId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_JournalRecord_Campaign_CampaignId");
        });

        modelBuilder.Entity<JournalParticipant>(entity =>
        {
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.RecordId).HasColumnType("char(36)");
            entity.Property(x => x.Side).HasColumnType("int");
            entity.Property(x => x.Position).HasColumnType("int");
            entity.Property(x => x.CharacterId).IsRequired(false).HasColumnType("char(36)");
            entity.Property(x => x.Name).IsRequired(false).HasColumnType("longtext");
            entity.HasKey(x => new { x.CampaignId, x.RecordId, x.Side, x.Position });
            entity.HasIndex(x => new { x.CampaignId, x.CharacterId, x.RecordId });
            entity.ToTable("JournalParticipant", table =>
                table.HasCheckConstraint(
                    "CK_JournalParticipant_Identity",
                    "(CharacterId IS NULL AND Name IS NOT NULL AND Name <> '') OR (CharacterId IS NOT NULL AND Name IS NULL)"));
            entity.HasOne<JournalRecord>().WithMany()
                .HasForeignKey(x => new { x.CampaignId, x.RecordId })
                .HasPrincipalKey(x => new { x.CampaignId, x.Id })
                .OnDelete(DeleteBehavior.Cascade)
                .HasConstraintName("FK_JournalParticipant_JournalRecord_CampaignId_RecordId");
            entity.HasOne<CharacterMetadata>().WithMany()
                .HasForeignKey(x => new { x.CampaignId, x.CharacterId })
                .HasPrincipalKey(x => new { x.CampaignId, x.Id })
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_JournalParticipant_CharacterMetadata_CampaignId_CharacterId");
        });
    }

    private static void ConfigureCatalog<TCatalog>(
        ModelBuilder modelBuilder,
        string definitionsTable,
        string entriesTable)
        where TCatalog : ICatalogType
    {
        var definition = modelBuilder.Entity<CatalogEntry<TCatalog>>();
        definition.Property(x => x.Id).ValueGeneratedNever().HasColumnType("char(36)");
        definition.Property(x => x.CampaignId).HasColumnType("int");
        definition.Property(x => x.Name).IsRequired().HasColumnType("longtext");
        definition.Property(x => x.CreatorUserId).IsRequired(false).HasColumnType("int");
        definition.Property(x => x.IsHidden).HasColumnType("tinyint(1)");
        definition.Property(x => x.QuantityUnit).IsRequired(false).HasColumnType("int");
        definition.Property(x => x.AllowNegative).HasColumnType("tinyint(1)");
        definition.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
        definition.HasKey(x => x.Id);
        definition.HasAlternateKey(x => new { x.CampaignId, x.Id });
        definition.HasIndex(x => x.CampaignId);
        definition.ToTable(definitionsTable, table =>
            table.HasCheckConstraint($"CK_{definitionsTable}_MetadataRevision", "MetadataRevision >= 1"));
        definition.HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName($"FK_{definitionsTable}_Campaign_CampaignId");

        var entry = modelBuilder.Entity<CharacterCatalogEntry<TCatalog>>();
        entry.Property(x => x.Id).ValueGeneratedNever().HasColumnType("char(36)");
        entry.Property(x => x.CampaignId).HasColumnType("int");
        entry.Property(x => x.CharacterId).HasColumnType("char(36)");
        entry.Property(x => x.CatalogEntryId).HasColumnType("char(36)");
        entry.Property(x => x.Quantity).IsRequired(false).HasColumnType("decimal(65,28)");
        entry.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
        entry.HasKey(x => x.Id);
        entry.HasIndex(x => new { x.CampaignId, x.CharacterId, x.CatalogEntryId });
        entry.HasIndex(x => new { x.CampaignId, x.CatalogEntryId });
        entry.ToTable(entriesTable, table =>
            table.HasCheckConstraint($"CK_{entriesTable}_MetadataRevision", "MetadataRevision >= 1"));
        entry.HasOne(x => x.Character).WithMany()
            .HasForeignKey(x => new { x.CampaignId, x.CharacterId })
            .HasPrincipalKey(x => new { x.CampaignId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        entry.HasOne(x => x.CatalogEntry).WithMany()
            .HasForeignKey(x => new { x.CampaignId, x.CatalogEntryId })
            .HasPrincipalKey(x => new { x.CampaignId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
    }

    private static void ConfigureBestiaryChoice<TCatalog>(
        ModelBuilder modelBuilder,
        string tableName,
        bool includeQuantity)
        where TCatalog : ICatalogType
    {
        var choice = modelBuilder.Entity<BestiaryCatalogChoice<TCatalog>>();
        choice.Property(x => x.Id).ValueGeneratedNever().HasColumnType("char(36)");
        choice.Property(x => x.CampaignId).HasColumnType("int");
        choice.Property(x => x.CreatureId).HasColumnType("char(36)");
        choice.Property(x => x.CatalogEntryId).HasColumnType("char(36)");
        if (includeQuantity)
            choice.Property(x => x.Quantity).IsRequired(false).HasColumnType("decimal(65,28)");
        else
            choice.Ignore(x => x.Quantity);
        choice.Property(x => x.Chance).IsRequired(false).HasColumnType("double");
        choice.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
        choice.HasKey(x => x.Id);
        choice.HasIndex(x => new { x.CampaignId, x.CreatureId });
        choice.HasIndex(x => new { x.CampaignId, x.CatalogEntryId });
        choice.ToTable(tableName, table =>
            table.HasCheckConstraint($"CK_{tableName}_MetadataRevision", "MetadataRevision >= 1"));
        choice.HasOne(x => x.Creature).WithMany()
            .HasForeignKey(x => new { x.CampaignId, x.CreatureId })
            .HasPrincipalKey(x => new { x.CampaignId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        choice.HasOne(x => x.CatalogEntry).WithMany()
            .HasForeignKey(x => new { x.CampaignId, x.CatalogEntryId })
            .HasPrincipalKey(x => new { x.CampaignId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
    }
}
