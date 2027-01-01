using Microsoft.EntityFrameworkCore;

namespace Tdn.Campaigns.Persistence.Migrations;

internal static class CharactersAndGameSystemModel
{
    internal static void BuildModel(ModelBuilder modelBuilder)
    {
        WorldSystemMaterialsModel.BuildModel(modelBuilder);
        var replaced = new[]
        {
            "Tdn.Campaigns.Sheets.TemplateMetadata",
            "Tdn.Campaigns.Sheets.CharacterMetadata",
            "Tdn.Campaigns.Sheets.CharacterAssignment",
            "Tdn.Campaigns.Sheets.BestiaryCreature",
            "Tdn.Campaigns.Sheets.FormulaMetadata",
            "Tdn.Campaigns.Sheets.ViewMetadata"
        };
        foreach (var foreignKey in modelBuilder.Model.GetEntityTypes()
                     .SelectMany(entity => entity.GetForeignKeys())
                     .Where(foreignKey => replaced.Contains(foreignKey.PrincipalEntityType.Name))
                     .ToArray())
            foreignKey.DeclaringEntityType.RemoveForeignKey(foreignKey);
        foreach (var entityName in replaced)
            modelBuilder.Ignore(entityName);

        ConfigureTemplate(modelBuilder);
        ConfigureCharacter(modelBuilder);
        ConfigureCreature(modelBuilder);
        ConfigureAssignment(modelBuilder);
        ConfigureNamedOwner(modelBuilder, "Tdn.Campaigns.Sheets.FormulaMetadata", "Formula", "FK_Formula_Campaign_CampaignId");
        ConfigureNamedOwner(modelBuilder, "Tdn.Campaigns.Sheets.ViewMetadata", "View", "FK_View_Campaign_CampaignId");
        ConfigureDependents(modelBuilder);
    }

    private static void ConfigureTemplate(ModelBuilder modelBuilder) =>
        modelBuilder.Entity("Tdn.Campaigns.Sheets.TemplateMetadata", entity =>
        {
            entity.Property<int>("CampaignId").ValueGeneratedNever().HasColumnType("int");
            entity.Property<string>("Name").IsRequired().HasColumnType("longtext");
            entity.Property<string>("Description").IsRequired().HasColumnType("longtext");
            entity.HasKey("CampaignId");
            entity.ToTable("CampaignTemplate");
            entity.HasOne("Tdn.Campaigns.Campaigns.Campaign", null).WithMany()
                .HasForeignKey("CampaignId").OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_CampaignTemplate_Campaign_CampaignId");
        });

    private static void ConfigureCharacter(ModelBuilder modelBuilder) =>
        modelBuilder.Entity("Tdn.Campaigns.Sheets.CharacterMetadata", entity =>
        {
            entity.Property<Guid>("Id").ValueGeneratedNever().HasColumnType("char(36)");
            entity.Property<int>("CampaignId").HasColumnType("int");
            entity.Property<string>("Name").IsRequired().HasColumnType("longtext");
            entity.Property<string>("Description").IsRequired().HasColumnType("longtext");
            entity.Property<int>("Importance").HasColumnType("int");
            entity.HasKey("Id");
            entity.HasAlternateKey("CampaignId", "Id");
            entity.ToTable("Character");
            entity.HasOne("Tdn.Campaigns.Campaigns.Campaign", null).WithMany()
                .HasForeignKey("CampaignId").OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_Character_Campaign_CampaignId");
        });

    private static void ConfigureCreature(ModelBuilder modelBuilder) =>
        modelBuilder.Entity("Tdn.Campaigns.Sheets.BestiaryCreature", entity =>
        {
            entity.Property<Guid>("Id").ValueGeneratedNever().HasColumnType("char(36)");
            entity.Property<int>("CampaignId").HasColumnType("int");
            entity.Property<string>("Name").IsRequired().HasColumnType("longtext");
            entity.Property<string>("Description").IsRequired().HasColumnType("longtext");
            entity.HasKey("Id");
            entity.HasAlternateKey("CampaignId", "Id");
            entity.ToTable("BestiaryCreature");
            entity.HasOne("Tdn.Campaigns.Campaigns.Campaign", null).WithMany()
                .HasForeignKey("CampaignId").OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_BestiaryCreature_Campaign_CampaignId");
        });

    private static void ConfigureAssignment(ModelBuilder modelBuilder) =>
        modelBuilder.Entity("Tdn.Campaigns.Sheets.CharacterAssignment", entity =>
        {
            entity.Property<int>("CampaignId").HasColumnType("int");
            entity.Property<Guid>("CharacterId").HasColumnType("char(36)");
            entity.Property<int>("UserId").HasColumnType("int");
            entity.Property<bool>("CanWrite").HasColumnType("tinyint(1)");
            entity.HasKey("CampaignId", "CharacterId", "UserId");
            entity.HasIndex("CampaignId", "UserId");
            entity.ToTable("CharacterAssignment");
            entity.HasOne("Tdn.Campaigns.Sheets.CharacterMetadata", null).WithMany()
                .HasForeignKey("CampaignId", "CharacterId").HasPrincipalKey("CampaignId", "Id")
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_CharacterAssignment_Character_CampaignId_CharacterId");
            entity.HasOne("Tdn.Campaigns.Campaigns.CampaignMember", null).WithMany()
                .HasForeignKey("CampaignId", "UserId").HasPrincipalKey("CampaignId", "UserId")
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("FK_CharacterAssignment_CampaignMember_CampaignId_UserId");
        });

    private static void ConfigureNamedOwner(ModelBuilder modelBuilder, string entityName, string tableName, string campaignForeignKey) =>
        modelBuilder.Entity(entityName, entity =>
        {
            entity.Property<Guid>("Id").ValueGeneratedNever().HasColumnType("char(36)");
            entity.Property<int>("CampaignId").HasColumnType("int");
            entity.Property<string>("Name").IsRequired().HasColumnType("longtext");
            entity.HasKey("Id");
            entity.HasIndex("CampaignId");
            entity.ToTable(tableName);
            entity.HasOne("Tdn.Campaigns.Campaigns.Campaign", null).WithMany()
                .HasForeignKey("CampaignId").OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName(campaignForeignKey);
        });

    private static void ConfigureDependents(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity("Tdn.Campaigns.Journal.JournalParticipant")
            .HasOne("Tdn.Campaigns.Sheets.CharacterMetadata", null).WithMany()
            .HasForeignKey("CampaignId", "CharacterId").HasPrincipalKey("CampaignId", "Id")
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("FK_JournalParticipant_Character_CampaignId_CharacterId");
        ConfigureCharacterCatalog(modelBuilder, "Item");
        ConfigureCharacterCatalog(modelBuilder, "Skill");
        ConfigureBestiaryChoices(modelBuilder, "Item");
        ConfigureBestiaryChoices(modelBuilder, "Skill");
    }

    private static void ConfigureCharacterCatalog(ModelBuilder modelBuilder, string category)
    {
        var catalogType = $"Tdn.Campaigns.Catalog.{category}Catalog";
        var entryName = $"Tdn.Campaigns.Catalog.CharacterCatalogEntry<{catalogType}>";
        modelBuilder.Entity(entryName)
            .HasOne("Tdn.Campaigns.Sheets.CharacterMetadata", "Character").WithMany()
            .HasForeignKey("CampaignId", "CharacterId").HasPrincipalKey("CampaignId", "Id")
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName($"FK_Character{category}s_Character_CampaignId_CharacterId");
    }

    private static void ConfigureBestiaryChoices(ModelBuilder modelBuilder, string category)
    {
        var catalogType = $"Tdn.Campaigns.Catalog.{category}Catalog";
        var table = $"Bestiary{category}Choices";
        var choiceName = $"Tdn.Campaigns.Catalog.BestiaryCatalogChoice<{catalogType}>";
        modelBuilder.Entity(choiceName)
            .HasOne("Tdn.Campaigns.Sheets.BestiaryCreature", "Creature").WithMany()
            .HasForeignKey("CampaignId", "CreatureId").HasPrincipalKey("CampaignId", "Id")
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName($"FK_{table}_BestiaryCreature_CampaignId_CreatureId");
    }
}
