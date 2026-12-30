using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;

namespace Tdn.Campaigns.Persistence.Migrations;

internal static class CampaignCalendarJournalModel
{
    internal static void BuildModel(ModelBuilder modelBuilder)
    {
        modelBuilder.HasAnnotation("ProductVersion", "9.0.11")
            .HasAnnotation("Relational:MaxIdentifierLength", 64);

        modelBuilder.Entity("Tdn.Campaigns.Campaigns.Campaign", entity =>
        {
            entity.Property<int>("Id").ValueGeneratedOnAdd().HasColumnType("int")
                .HasAnnotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn);
            entity.Property<string>("Name").IsRequired().HasColumnType("longtext");
            entity.HasKey("Id");
            entity.ToTable("Campaign");
        });

        modelBuilder.Entity("Tdn.Campaigns.Campaigns.CampaignMember", entity =>
        {
            entity.Property<int>("CampaignId").HasColumnType("int");
            entity.Property<int>("UserId").HasColumnType("int");
            entity.Property<bool>("IsAdmin").HasColumnType("tinyint(1)");
            entity.HasKey("CampaignId", "UserId");
            entity.HasIndex("UserId");
            entity.ToTable("CampaignMember");
            entity.HasOne("Tdn.Campaigns.Campaigns.Campaign", null).WithMany()
                .HasForeignKey("CampaignId")
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_CampaignMember_Campaign_CampaignId");
        });

        modelBuilder.Entity("Tdn.Campaigns.Sheets.TemplateMetadata", entity =>
        {
            entity.Property<int>("CampaignId").ValueGeneratedNever().HasColumnType("int");
            entity.Property<string>("Name").IsRequired().HasColumnType("longtext");
            entity.Property<long>("MetadataRevision").IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey("CampaignId");
            entity.ToTable("CampaignTemplates", table =>
                table.HasCheckConstraint("CK_CampaignTemplates_MetadataRevision", "MetadataRevision >= 1"));
            entity.HasOne("Tdn.Campaigns.Campaigns.Campaign", "Campaign").WithMany()
                .HasForeignKey("CampaignId")
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_CampaignTemplates_Campaign_CampaignId");
        });

        modelBuilder.Entity("Tdn.Campaigns.Sheets.CharacterMetadata", entity =>
        {
            entity.Property<Guid>("Id").ValueGeneratedOnAdd().HasColumnType("char(36)");
            entity.Property<int>("CampaignId").HasColumnType("int");
            entity.Property<string>("Name").IsRequired().HasColumnType("longtext");
            entity.Property<int>("Importance").HasColumnType("int");
            entity.Property<long>("MetadataRevision").IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey("Id");
            entity.HasAlternateKey("CampaignId", "Id");
            entity.ToTable("CharacterMetadata", table =>
                table.HasCheckConstraint("CK_CharacterMetadata_MetadataRevision", "MetadataRevision >= 1"));
            entity.HasOne("Tdn.Campaigns.Campaigns.Campaign", "Campaign").WithMany()
                .HasForeignKey("CampaignId")
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_CharacterMetadata_Campaign_CampaignId");
        });

        modelBuilder.Entity("Tdn.Campaigns.Sheets.BestiaryCreature", entity =>
        {
            entity.Property<Guid>("Id").ValueGeneratedNever().HasColumnType("char(36)");
            entity.Property<int>("CampaignId").HasColumnType("int");
            entity.Property<string>("Name").IsRequired().HasColumnType("longtext");
            entity.Property<long>("MetadataRevision").IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey("Id");
            entity.HasAlternateKey("CampaignId", "Id");
            entity.ToTable("BestiaryCreatures", table =>
                table.HasCheckConstraint("CK_BestiaryCreatures_MetadataRevision", "MetadataRevision >= 1"));
            entity.HasOne("Tdn.Campaigns.Campaigns.Campaign", "Campaign").WithMany()
                .HasForeignKey("CampaignId")
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_BestiaryCreatures_Campaign_CampaignId");
        });

        modelBuilder.Entity("Tdn.Campaigns.Sheets.CharacterAssignment", entity =>
        {
            entity.Property<int>("CampaignId").HasColumnType("int");
            entity.Property<Guid>("CharacterId").HasColumnType("char(36)");
            entity.Property<int>("UserId").HasColumnType("int");
            entity.Property<bool>("CanWrite").HasColumnType("tinyint(1)");
            entity.Property<long>("MetadataRevision").IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey("CampaignId", "CharacterId", "UserId");
            entity.HasIndex("CampaignId", "UserId");
            entity.ToTable("CharacterAssignments", table =>
                table.HasCheckConstraint("CK_CharacterAssignments_MetadataRevision", "MetadataRevision >= 1"));
            entity.HasOne("Tdn.Campaigns.Sheets.CharacterMetadata", "Character").WithMany()
                .HasForeignKey("CampaignId", "CharacterId")
                .HasPrincipalKey("CampaignId", "Id")
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne("Tdn.Campaigns.Campaigns.CampaignMember", "CampaignMember").WithMany()
                .HasForeignKey("CampaignId", "UserId")
                .HasPrincipalKey("CampaignId", "UserId")
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_CharacterAssignments_CampaignMember_CampaignId_UserId");
        });

        modelBuilder.Entity("Tdn.Campaigns.Sheets.FormulaMetadata", entity =>
        {
            entity.Property<Guid>("Id").ValueGeneratedOnAdd().HasColumnType("char(36)");
            entity.Property<int>("CampaignId").HasColumnType("int");
            entity.Property<string>("Name").IsRequired().HasColumnType("longtext");
            entity.Property<long>("MetadataRevision").IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey("Id");
            entity.HasAlternateKey("CampaignId", "Id");
            entity.ToTable("FormulaMetadata", table =>
                table.HasCheckConstraint("CK_FormulaMetadata_MetadataRevision", "MetadataRevision >= 1"));
            entity.HasOne("Tdn.Campaigns.Campaigns.Campaign", "Campaign").WithMany()
                .HasForeignKey("CampaignId")
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_FormulaMetadata_Campaign_CampaignId");
        });

        modelBuilder.Entity("Tdn.Campaigns.Sheets.ViewMetadata", entity =>
        {
            entity.Property<Guid>("Id").ValueGeneratedOnAdd().HasColumnType("char(36)");
            entity.Property<int>("CampaignId").HasColumnType("int");
            entity.Property<string>("Name").IsRequired().HasColumnType("longtext");
            entity.Property<long>("MetadataRevision").IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey("Id");
            entity.HasAlternateKey("CampaignId", "Id");
            entity.ToTable("ViewMetadata", table =>
                table.HasCheckConstraint("CK_ViewMetadata_MetadataRevision", "MetadataRevision >= 1"));
            entity.HasOne("Tdn.Campaigns.Campaigns.Campaign", "Campaign").WithMany()
                .HasForeignKey("CampaignId")
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_ViewMetadata_Campaign_CampaignId");
        });

        ConfigureCatalog(modelBuilder, "Item");
        ConfigureCatalog(modelBuilder, "Skill");
        ConfigureBestiaryChoice(modelBuilder, "Item");
        ConfigureBestiaryChoice(modelBuilder, "Skill");

        modelBuilder.Entity("Tdn.Campaigns.WorldContent.WorldMaterial", entity =>
        {
            entity.Property<Guid>("Id").ValueGeneratedNever().HasColumnType("char(36)");
            entity.Property<int>("CampaignId").HasColumnType("int");
            entity.Property<string>("Kind").IsRequired().HasColumnType("varchar(32)");
            entity.Property<string>("Scope").IsRequired().ValueGeneratedOnAdd()
                .HasColumnType("varchar(32)").HasDefaultValue("world");
            entity.Property<string>("Title").IsRequired().HasColumnType("longtext");
            entity.Property<string>("Description").IsRequired().HasColumnType("longtext");
            entity.Property<string>("Tags").IsRequired().HasColumnType("longtext");
            entity.Property<bool>("IsPublished").IsRequired().ValueGeneratedOnAdd()
                .HasColumnType("tinyint(1)").HasDefaultValue(false);
            entity.Property<long>("MetadataRevision").IsConcurrencyToken().HasColumnType("bigint");
            entity.HasKey("Id");
            entity.HasAlternateKey("CampaignId", "Id");
            entity.HasIndex("CampaignId", "Scope", "Kind");
            entity.ToTable("WorldMaterials", table =>
                table.HasCheckConstraint("CK_WorldMaterials_MetadataRevision", "MetadataRevision >= 1"));
            entity.HasOne("Tdn.Campaigns.Campaigns.Campaign", "Campaign").WithMany()
                .HasForeignKey("CampaignId")
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_WorldMaterials_Campaign_CampaignId");
        });

        modelBuilder.Entity("Tdn.Campaigns.Journal.JournalRecord", entity =>
        {
            entity.Property<Guid>("Id").ValueGeneratedNever().HasColumnType("char(36)");
            entity.Property<int>("CampaignId").HasColumnType("int");
            entity.Property<int>("AuthorType").HasColumnType("int");
            entity.Property<int>("AuthorId").HasColumnType("int");
            entity.Property<int>("Kind").HasColumnType("int");
            entity.Property<string>("Title").IsRequired().HasColumnType("longtext");
            entity.Property<bool>("Closed").HasColumnType("tinyint(1)");
            entity.Property<int?>("DeadlineYear").IsRequired(false).HasColumnType("int");
            entity.Property<int?>("DeadlineMonth").IsRequired(false).HasColumnType("int");
            entity.Property<int?>("DeadlineDay").IsRequired(false).HasColumnType("int");
            entity.Property<string>("HistoricalDeadline").IsRequired(false).HasColumnType("longtext");
            entity.HasKey("Id");
            entity.HasAlternateKey("CampaignId", "Id");
            entity.HasIndex("CampaignId", "Kind", "Closed");
            entity.HasIndex("CampaignId", "DeadlineYear", "DeadlineMonth");
            entity.ToTable("JournalRecord", table =>
                table.HasCheckConstraint(
                    "CK_JournalRecord_Deadline",
                    "((DeadlineYear IS NULL AND DeadlineMonth IS NULL AND DeadlineDay IS NULL) OR (DeadlineYear IS NOT NULL AND DeadlineMonth IS NOT NULL AND DeadlineDay IS NOT NULL)) AND NOT (DeadlineYear IS NOT NULL AND HistoricalDeadline IS NOT NULL)"));
            entity.HasOne("Tdn.Campaigns.Campaigns.Campaign", null).WithMany()
                .HasForeignKey("CampaignId")
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_JournalRecord_Campaign_CampaignId");
        });

        modelBuilder.Entity("Tdn.Campaigns.Journal.JournalParticipant", entity =>
        {
            entity.Property<int>("CampaignId").HasColumnType("int");
            entity.Property<Guid>("RecordId").HasColumnType("char(36)");
            entity.Property<int>("Side").HasColumnType("int");
            entity.Property<int>("Position").HasColumnType("int");
            entity.Property<Guid?>("CharacterId").IsRequired(false).HasColumnType("char(36)");
            entity.Property<string>("Name").IsRequired(false).HasColumnType("longtext");
            entity.HasKey("CampaignId", "RecordId", "Side", "Position");
            entity.HasIndex("CampaignId", "CharacterId", "RecordId");
            entity.ToTable("JournalParticipant", table =>
                table.HasCheckConstraint(
                    "CK_JournalParticipant_Identity",
                    "(CharacterId IS NULL AND Name IS NOT NULL AND Name <> '') OR (CharacterId IS NOT NULL AND Name IS NULL)"));
            entity.HasOne("Tdn.Campaigns.Journal.JournalRecord", null).WithMany()
                .HasForeignKey("CampaignId", "RecordId")
                .HasPrincipalKey("CampaignId", "Id")
                .OnDelete(DeleteBehavior.Cascade)
                .HasConstraintName("FK_JournalParticipant_JournalRecord_CampaignId_RecordId");
            entity.HasOne("Tdn.Campaigns.Sheets.CharacterMetadata", null).WithMany()
                .HasForeignKey("CampaignId", "CharacterId")
                .HasPrincipalKey("CampaignId", "Id")
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_JournalParticipant_CharacterMetadata_CampaignId_CharacterId");
        });
    }

    private static void ConfigureCatalog(ModelBuilder modelBuilder, string category)
    {
        var catalogType = $"Tdn.Campaigns.Catalog.{category}Catalog";
        var definitionsTable = $"{category}Definitions";
        var entriesTable = $"Character{category}s";
        var definitionName = $"Tdn.Campaigns.Catalog.CatalogEntry<{catalogType}>";
        var entryName = $"Tdn.Campaigns.Catalog.CharacterCatalogEntry<{catalogType}>";

        modelBuilder.Entity(definitionName, definition =>
        {
            definition.Property<Guid>("Id").ValueGeneratedNever().HasColumnType("char(36)");
            definition.Property<int>("CampaignId").HasColumnType("int");
            definition.Property<string>("Name").IsRequired().HasColumnType("longtext");
            definition.Property<int?>("CreatorUserId").IsRequired(false).HasColumnType("int");
            definition.Property<bool>("IsHidden").HasColumnType("tinyint(1)");
            definition.Property<int?>("QuantityUnit").IsRequired(false).HasColumnType("int");
            definition.Property<bool>("AllowNegative").HasColumnType("tinyint(1)");
            definition.Property<long>("MetadataRevision").IsConcurrencyToken().HasColumnType("bigint");
            definition.HasKey("Id");
            definition.HasAlternateKey("CampaignId", "Id");
            definition.HasIndex("CampaignId");
            definition.ToTable(definitionsTable, table =>
                table.HasCheckConstraint($"CK_{definitionsTable}_MetadataRevision", "MetadataRevision >= 1"));
            definition.HasOne("Tdn.Campaigns.Campaigns.Campaign", "Campaign").WithMany()
                .HasForeignKey("CampaignId")
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName($"FK_{definitionsTable}_Campaign_CampaignId");
        });

        modelBuilder.Entity(entryName, entry =>
        {
            entry.Property<Guid>("Id").ValueGeneratedNever().HasColumnType("char(36)");
            entry.Property<int>("CampaignId").HasColumnType("int");
            entry.Property<Guid>("CharacterId").HasColumnType("char(36)");
            entry.Property<Guid>("CatalogEntryId").HasColumnType("char(36)");
            entry.Property<decimal?>("Quantity").IsRequired(false).HasColumnType("decimal(65,28)");
            entry.Property<long>("MetadataRevision").IsConcurrencyToken().HasColumnType("bigint");
            entry.HasKey("Id");
            entry.HasIndex("CampaignId", "CharacterId", "CatalogEntryId");
            entry.HasIndex("CampaignId", "CatalogEntryId");
            entry.ToTable(entriesTable, table =>
                table.HasCheckConstraint($"CK_{entriesTable}_MetadataRevision", "MetadataRevision >= 1"));
            entry.HasOne("Tdn.Campaigns.Sheets.CharacterMetadata", "Character").WithMany()
                .HasForeignKey("CampaignId", "CharacterId")
                .HasPrincipalKey("CampaignId", "Id")
                .OnDelete(DeleteBehavior.Restrict);
            entry.HasOne(definitionName, "CatalogEntry").WithMany()
                .HasForeignKey("CampaignId", "CatalogEntryId")
                .HasPrincipalKey("CampaignId", "Id")
                .OnDelete(DeleteBehavior.Restrict);
        });
    }

    private static void ConfigureBestiaryChoice(ModelBuilder modelBuilder, string category)
    {
        var catalogType = $"Tdn.Campaigns.Catalog.{category}Catalog";
        var tableName = $"Bestiary{category}Choices";
        var choiceName = $"Tdn.Campaigns.Catalog.BestiaryCatalogChoice<{catalogType}>";
        var definitionName = $"Tdn.Campaigns.Catalog.CatalogEntry<{catalogType}>";

        modelBuilder.Entity(choiceName, choice =>
        {
            choice.Property<Guid>("Id").ValueGeneratedNever().HasColumnType("char(36)");
            choice.Property<int>("CampaignId").HasColumnType("int");
            choice.Property<Guid>("CreatureId").HasColumnType("char(36)");
            choice.Property<Guid>("CatalogEntryId").HasColumnType("char(36)");
            if (category == "Item")
                choice.Property<decimal?>("Quantity").IsRequired(false).HasColumnType("decimal(65,28)");
            choice.Property<double?>("Chance").IsRequired(false).HasColumnType("double");
            choice.Property<long>("MetadataRevision").IsConcurrencyToken().HasColumnType("bigint");
            choice.HasKey("Id");
            choice.HasIndex("CampaignId", "CreatureId");
            choice.HasIndex("CampaignId", "CatalogEntryId");
            choice.ToTable(tableName, table =>
                table.HasCheckConstraint($"CK_{tableName}_MetadataRevision", "MetadataRevision >= 1"));
            choice.HasOne("Tdn.Campaigns.Sheets.BestiaryCreature", "Creature").WithMany()
                .HasForeignKey("CampaignId", "CreatureId")
                .HasPrincipalKey("CampaignId", "Id")
                .OnDelete(DeleteBehavior.Restrict);
            choice.HasOne(definitionName, "CatalogEntry").WithMany()
                .HasForeignKey("CampaignId", "CatalogEntryId")
                .HasPrincipalKey("CampaignId", "Id")
                .OnDelete(DeleteBehavior.Restrict);
        });
    }
}
