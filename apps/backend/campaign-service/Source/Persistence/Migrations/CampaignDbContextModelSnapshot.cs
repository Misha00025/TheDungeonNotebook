using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Pomelo.EntityFrameworkCore.MySql.Metadata;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.WorldContent;
using Tdn.Campaigns.Calendar;
using Tdn.Campaigns.Journal;

namespace Tdn.Campaigns.Persistence.Migrations;

[DbContext(typeof(CampaignDbContext))]
public sealed class CampaignDbContextModelSnapshot : ModelSnapshot
{
    protected override void BuildModel(ModelBuilder modelBuilder)
    {
        BuildFrozenModel(modelBuilder);
        ConfigureBestiary(modelBuilder);
        ConfigureCalendar(modelBuilder);
        ConfigureJournal(modelBuilder);
    }

    private static void ConfigureJournal(ModelBuilder modelBuilder)
    {
        var record = modelBuilder.Entity<JournalRecord>();
        record.Property(x => x.Id).ValueGeneratedNever().HasColumnType("char(36)");
        record.Property(x => x.CampaignId).HasColumnType("int");
        record.Property(x => x.AuthorType).HasColumnType("int");
        record.Property(x => x.AuthorId).HasColumnType("int");
        record.Property(x => x.Kind).HasColumnType("int");
        record.Property(x => x.Title).IsRequired().HasColumnType("longtext");
        record.Property(x => x.Description).IsRequired().HasColumnType("longtext");
        record.Property(x => x.Closed).HasColumnType("tinyint(1)");
        record.Property(x => x.Revision).IsConcurrencyToken().HasColumnType("bigint");
        record.Property(x => x.StatusId).IsRequired(false).HasColumnType("char(36)");
        record.Property(x => x.DeadlineYear).IsRequired(false).HasColumnType("int");
        record.Property(x => x.DeadlineMonth).IsRequired(false).HasColumnType("int");
        record.Property(x => x.DeadlineDay).IsRequired(false).HasColumnType("int");
        record.Property(x => x.HistoricalDeadline).IsRequired(false).HasColumnType("longtext");
        record.HasKey(x => x.Id);
        record.HasAlternateKey(x => new { x.CampaignId, x.Id });
        record.HasIndex(x => new { x.CampaignId, x.Kind, x.Closed });
        record.HasIndex(x => new { x.CampaignId, x.StatusId });
        record.ToTable("JournalRecords", t =>
        {
            t.HasCheckConstraint("CK_JournalRecords_Revision", "Revision >= 1");
            t.HasCheckConstraint("CK_JournalRecords_Deadline", "((DeadlineYear IS NULL AND DeadlineMonth IS NULL AND DeadlineDay IS NULL) OR (DeadlineYear IS NOT NULL AND DeadlineMonth IS NOT NULL AND DeadlineDay IS NOT NULL)) AND NOT (DeadlineYear IS NOT NULL AND HistoricalDeadline IS NOT NULL)");
        });
        record.HasOne<Campaign>().WithMany().HasForeignKey(x => x.CampaignId).OnDelete(DeleteBehavior.Restrict).IsRequired();
        record.HasOne(x => x.Status).WithMany().HasForeignKey(x => new { x.CampaignId, x.StatusId }).HasPrincipalKey(x => new { x.CampaignId, x.Id }).OnDelete(DeleteBehavior.Restrict);

        var status = modelBuilder.Entity<JournalStatus>();
        status.Property(x => x.Id).ValueGeneratedNever().HasColumnType("char(36)");
        status.Property(x => x.CampaignId).HasColumnType("int");
        status.Property(x => x.Name).IsRequired().HasColumnType("longtext");
        status.Property(x => x.Revision).IsConcurrencyToken().HasColumnType("bigint");
        status.HasKey(x => x.Id);
        status.HasAlternateKey(x => new { x.CampaignId, x.Id });
        status.HasIndex(x => x.CampaignId);
        status.ToTable("JournalStatuses", t => t.HasCheckConstraint("CK_JournalStatuses_Revision", "Revision >= 1"));
        status.HasOne<Campaign>().WithMany().HasForeignKey(x => x.CampaignId).OnDelete(DeleteBehavior.Restrict).IsRequired();

        var participant = modelBuilder.Entity<JournalParticipant>();
        participant.Property(x => x.CampaignId).HasColumnType("int");
        participant.Property(x => x.RecordId).HasColumnType("char(36)");
        participant.Property(x => x.Side).HasColumnType("int");
        participant.Property(x => x.Position).HasColumnType("int");
        participant.Property(x => x.CharacterId).IsRequired(false).HasColumnType("char(36)");
        participant.Property(x => x.Name).IsRequired(false).HasColumnType("longtext");
        participant.HasKey(x => new { x.CampaignId, x.RecordId, x.Side, x.Position });
        participant.HasIndex(x => new { x.CampaignId, x.Side, x.Position });
        participant.HasIndex(x => new { x.CampaignId, x.CharacterId, x.RecordId });
        participant.ToTable("JournalParticipants", t => t.HasCheckConstraint("CK_JournalParticipants_Identity", "(CharacterId IS NULL AND Name IS NOT NULL) OR (CharacterId IS NOT NULL AND Name IS NULL)"));
        participant.HasOne(x => x.Record).WithMany(x => x.Participants).HasForeignKey(x => new { x.CampaignId, x.RecordId }).HasPrincipalKey(x => new { x.CampaignId, x.Id }).OnDelete(DeleteBehavior.Cascade).IsRequired();
        participant.HasOne(x => x.Character).WithMany().HasForeignKey(x => new { x.CampaignId, x.CharacterId }).HasPrincipalKey(x => new { x.CampaignId, x.Id }).OnDelete(DeleteBehavior.Restrict);
    }

    private static void ConfigureBestiary(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<BestiaryCreature>(entity =>
        {
            entity.Property(x => x.Id).ValueGeneratedNever().HasColumnType("char(36)");
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.Name).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey(x => x.Id);
            entity.HasAlternateKey(x => new { x.CampaignId, x.Id });
            entity.ToTable("BestiaryCreatures", table => table.HasCheckConstraint("CK_BestiaryCreatures_MetadataRevision", "MetadataRevision >= 1"));
        });
        modelBuilder.Entity<BestiaryCreature>().HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId).OnDelete(DeleteBehavior.Restrict).IsRequired();
        ConfigureBestiaryChoice<ItemCatalog>(modelBuilder, "BestiaryItemChoices");
        ConfigureBestiaryChoice<SkillCatalog>(modelBuilder, "BestiarySkillChoices");
    }

    private static void ConfigureCalendar(ModelBuilder modelBuilder)
    {
        var calendar = modelBuilder.Entity<CalendarEntity>();
        calendar.Property(x => x.CampaignId).ValueGeneratedNever().HasColumnType("int");
        calendar.Property(x => x.Revision).IsConcurrencyToken().HasColumnType("bigint");
        calendar.Property(x => x.RulesJson).IsRequired().HasColumnType("longtext");
        calendar.Property(x => x.CurrentYear).HasColumnType("int");
        calendar.Property(x => x.CurrentMonth).HasColumnType("int");
        calendar.Property(x => x.CurrentDay).HasColumnType("int");
        calendar.HasKey(x => x.CampaignId);
        calendar.ToTable("CampaignCalendars", table => table.HasCheckConstraint("CK_CampaignCalendars_Revision", "Revision >= 1"));
        calendar.HasOne<Campaign>().WithMany().HasForeignKey(x => x.CampaignId).OnDelete(DeleteBehavior.Cascade).IsRequired();
    }

    private static void ConfigureBestiaryChoice<TCatalog>(ModelBuilder modelBuilder, string table) where TCatalog : ICatalogType
    {
        var choice = modelBuilder.Entity<BestiaryCatalogChoice<TCatalog>>();
        choice.ToTable(table, t => t.HasCheckConstraint($"CK_{table}_MetadataRevision", "MetadataRevision >= 1"));
        choice.HasKey(x => x.Id);
        choice.Property(x => x.Id).ValueGeneratedNever().HasColumnType("char(36)");
        choice.Property(x => x.CampaignId).HasColumnType("int");
        choice.Property(x => x.CreatureId).HasColumnType("char(36)");
        choice.Property(x => x.CatalogEntryId).HasColumnType("char(36)");
        if (TCatalog.HasQuantity) choice.Property(x => x.Quantity).HasColumnType("decimal(65,28)");
        else choice.Ignore(x => x.Quantity);
        choice.Property(x => x.Chance).HasColumnType("double");
        choice.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
        choice.HasIndex(x => new { x.CampaignId, x.CreatureId });
        choice.HasIndex(x => new { x.CampaignId, x.CatalogEntryId });
        choice.HasOne(x => x.Creature).WithMany().HasForeignKey(x => new { x.CampaignId, x.CreatureId }).HasPrincipalKey(x => new { x.CampaignId, x.Id }).OnDelete(DeleteBehavior.Restrict).IsRequired();
        choice.HasOne(x => x.CatalogEntry).WithMany().HasForeignKey(x => new { x.CampaignId, x.CatalogEntryId }).HasPrincipalKey(x => new { x.CampaignId, x.Id }).OnDelete(DeleteBehavior.Restrict).IsRequired();
    }

    public static void BuildFrozenModel(ModelBuilder modelBuilder)
    {
        modelBuilder.HasAnnotation("ProductVersion", "9.0.11")
            .HasAnnotation("Relational:MaxIdentifierLength", 64);

        modelBuilder.Entity<Campaign>(entity =>
        {
            entity.Property(x => x.Id).ValueGeneratedOnAdd()
                .HasColumnType("int")
                .HasAnnotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn);
            entity.Property(x => x.Name).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.Property(x => x.CalendarRevision).HasColumnType("bigint");
            entity.Property(x => x.CreationRequestId).HasColumnType("char(36)");
            entity.Property(x => x.CreatedByType).HasColumnType("int");
            entity.Property(x => x.CreatedById).HasColumnType("int");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => x.CreationRequestId).IsUnique();
            entity.ToTable("Campaigns", table =>
            {
                table.HasCheckConstraint("CK_Campaigns_MetadataRevision", "MetadataRevision >= 1");
                table.HasCheckConstraint("CK_Campaigns_CalendarRevision", "CalendarRevision >= 0");
            });
        });

        modelBuilder.Entity<CampaignMember>(entity =>
        {
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.UserId).HasColumnType("int");
            entity.Property(x => x.IsAdmin).HasColumnType("tinyint(1)");
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey(x => new { x.CampaignId, x.UserId });
            entity.HasIndex(x => x.UserId);
            entity.ToTable("CampaignMembers", table => table.HasCheckConstraint("CK_CampaignMembers_MetadataRevision", "MetadataRevision >= 1"));
        });

        modelBuilder.Entity<CampaignMember>()
            .HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict).IsRequired();

        modelBuilder.Entity<TemplateMetadata>(entity =>
        {
            entity.Property(x => x.CampaignId).ValueGeneratedNever().HasColumnType("int");
            entity.Property(x => x.Name).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey(x => x.CampaignId);
            entity.ToTable("CampaignTemplates", table => table.HasCheckConstraint("CK_CampaignTemplates_MetadataRevision", "MetadataRevision >= 1"));
        });

        modelBuilder.Entity<TemplateMetadata>()
            .HasOne(x => x.Campaign).WithOne(x => x.Template).HasForeignKey<TemplateMetadata>(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict).IsRequired();

        modelBuilder.Entity<CharacterMetadata>(entity =>
        {
            entity.Property(x => x.Id).ValueGeneratedOnAdd().HasColumnType("char(36)");
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.Name).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.Importance).HasColumnType("int");
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey(x => x.Id);
            entity.HasAlternateKey(x => new { x.CampaignId, x.Id });
            entity.ToTable("CharacterMetadata", table => table.HasCheckConstraint("CK_CharacterMetadata_MetadataRevision", "MetadataRevision >= 1"));
        });

        modelBuilder.Entity<CharacterMetadata>()
            .HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict).IsRequired();

        modelBuilder.Entity<CharacterAssignment>(entity =>
        {
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.CharacterId).HasColumnType("char(36)");
            entity.Property(x => x.UserId).HasColumnType("int");
            entity.Property(x => x.CanWrite).HasColumnType("tinyint(1)");
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey(x => new { x.CampaignId, x.CharacterId, x.UserId });
            entity.HasIndex(x => new { x.CampaignId, x.UserId });
            entity.ToTable("CharacterAssignments", table => table.HasCheckConstraint("CK_CharacterAssignments_MetadataRevision", "MetadataRevision >= 1"));
        });

        modelBuilder.Entity<CharacterAssignment>()
            .HasOne(x => x.Character).WithMany().HasForeignKey(x => new { x.CampaignId, x.CharacterId })
            .HasPrincipalKey(x => new { x.CampaignId, x.Id }).OnDelete(DeleteBehavior.Restrict).IsRequired();
        modelBuilder.Entity<CharacterAssignment>()
            .HasOne(x => x.CampaignMember).WithMany().HasForeignKey(x => new { x.CampaignId, x.UserId })
            .HasPrincipalKey(x => new { x.CampaignId, x.UserId }).OnDelete(DeleteBehavior.Restrict).IsRequired();

        modelBuilder.Entity<FormulaMetadata>(entity =>
        {
            entity.Property(x => x.Id).ValueGeneratedOnAdd().HasColumnType("char(36)");
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.Name).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey(x => x.Id);
            entity.HasAlternateKey(x => new { x.CampaignId, x.Id });
            entity.ToTable("FormulaMetadata", table => table.HasCheckConstraint("CK_FormulaMetadata_MetadataRevision", "MetadataRevision >= 1"));
        });

        modelBuilder.Entity<FormulaMetadata>()
            .HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict).IsRequired();

        modelBuilder.Entity<ViewMetadata>(entity =>
        {
            entity.Property(x => x.Id).ValueGeneratedOnAdd().HasColumnType("char(36)");
            entity.Property(x => x.CampaignId).HasColumnType("int");
            entity.Property(x => x.Name).IsRequired().HasColumnType("longtext");
            entity.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey(x => x.Id);
            entity.HasAlternateKey(x => new { x.CampaignId, x.Id });
            entity.ToTable("ViewMetadata", table => table.HasCheckConstraint("CK_ViewMetadata_MetadataRevision", "MetadataRevision >= 1"));
        });

        modelBuilder.Entity<ViewMetadata>()
            .HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId)
            .OnDelete(DeleteBehavior.Restrict).IsRequired();

        ConfigureCatalog<ItemCatalog>(modelBuilder, "ItemDefinitions", "CharacterItems");
        ConfigureCatalog<SkillCatalog>(modelBuilder, "SkillDefinitions", "CharacterSkills");
        var material = modelBuilder.Entity<WorldMaterial>();
        material.ToTable("WorldMaterials", table => table.HasCheckConstraint("CK_WorldMaterials_MetadataRevision", "MetadataRevision >= 1"));
        material.HasKey(x => x.Id);
        material.HasAlternateKey(x => new { x.CampaignId, x.Id });
        material.Property(x => x.Id).ValueGeneratedNever().HasColumnType("char(36)");
        material.Property(x => x.CampaignId).HasColumnType("int");
        material.Property(x => x.Kind).IsRequired().HasColumnType("varchar(32)");
        material.Property(x => x.Scope).IsRequired().ValueGeneratedOnAdd().HasColumnType("varchar(32)").HasDefaultValue("world");
        material.Property(x => x.Title).IsRequired().HasColumnType("longtext");
        material.Property(x => x.Description).IsRequired().HasColumnType("longtext");
        material.Property(x => x.Tags).IsRequired().HasColumnType("longtext");
        material.Property(x => x.IsPublished).IsRequired().ValueGeneratedOnAdd().HasColumnType("tinyint(1)").HasDefaultValue(false);
        material.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
        material.HasIndex(x => new { x.CampaignId, x.Scope, x.Kind });
        modelBuilder.Entity<WorldMaterial>().HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId).OnDelete(DeleteBehavior.Restrict).IsRequired();

    }

    private static void ConfigureCatalog<TCatalog>(ModelBuilder modelBuilder, string definitionTable, string characterTable) where TCatalog : ICatalogType
    {
        var definition = modelBuilder.Entity<CatalogEntry<TCatalog>>();
        definition.ToTable(definitionTable, table => table.HasCheckConstraint($"CK_{definitionTable}_MetadataRevision", "MetadataRevision >= 1"));
        definition.HasKey(x => x.Id);
        definition.HasAlternateKey(x => new { x.CampaignId, x.Id });
        definition.Property(x => x.Id).ValueGeneratedNever().HasColumnType("char(36)");
        definition.Property(x => x.CampaignId).HasColumnType("int");
        definition.Property(x => x.Name).IsRequired().HasColumnType("longtext");
        definition.Property(x => x.CreatorUserId).IsRequired(false).HasColumnType("int");
        definition.Property(x => x.IsHidden).IsRequired().HasColumnType("tinyint(1)");
        definition.Property(x => x.QuantityUnit).IsRequired(false).HasColumnType("int");
        definition.Property(x => x.AllowNegative).IsRequired().HasColumnType("tinyint(1)");
        definition.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
        definition.HasIndex(x => x.CampaignId);
        definition.HasOne(x => x.Campaign).WithMany().HasForeignKey(x => x.CampaignId).OnDelete(DeleteBehavior.Restrict).IsRequired();

        var characterEntry = modelBuilder.Entity<CharacterCatalogEntry<TCatalog>>();
        characterEntry.ToTable(characterTable, table => table.HasCheckConstraint($"CK_{characterTable}_MetadataRevision", "MetadataRevision >= 1"));
        characterEntry.HasKey(x => x.Id);
        characterEntry.Property(x => x.Id).ValueGeneratedNever().HasColumnType("char(36)");
        characterEntry.Property(x => x.CampaignId).HasColumnType("int");
        characterEntry.Property(x => x.CharacterId).HasColumnType("char(36)");
        characterEntry.Property(x => x.CatalogEntryId).HasColumnType("char(36)");
        characterEntry.Property(x => x.Quantity).HasColumnType("decimal(65,28)");
        characterEntry.Property(x => x.MetadataRevision).IsConcurrencyToken().HasColumnType("bigint");
        characterEntry.HasIndex(x => new { x.CampaignId, x.CharacterId, x.CatalogEntryId });
        characterEntry.HasIndex(x => new { x.CampaignId, x.CatalogEntryId });
        characterEntry.HasOne(x => x.Character).WithMany().HasForeignKey(x => new { x.CampaignId, x.CharacterId }).HasPrincipalKey(x => new { x.CampaignId, x.Id }).OnDelete(DeleteBehavior.Restrict).IsRequired();
        characterEntry.HasOne(x => x.CatalogEntry).WithMany().HasForeignKey(x => new { x.CampaignId, x.CatalogEntryId }).HasPrincipalKey(x => new { x.CampaignId, x.Id }).OnDelete(DeleteBehavior.Restrict).IsRequired();

    }
}
