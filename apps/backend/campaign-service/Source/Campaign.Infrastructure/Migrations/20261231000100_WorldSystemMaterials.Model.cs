using Microsoft.EntityFrameworkCore;

namespace Tdn.Campaigns.Persistence.Migrations;

internal static class WorldSystemMaterialsModel
{
    internal static void BuildModel(ModelBuilder modelBuilder)
    {
        CampaignCalendarJournalModel.BuildModel(modelBuilder);
        modelBuilder.Ignore("Tdn.Campaigns.WorldContent.WorldMaterial");

        ConfigureMaterial(modelBuilder, "Tdn.Campaigns.Materials.WorldMaterial", "WorldMaterial");
        ConfigureMaterial(modelBuilder, "Tdn.Campaigns.Materials.SystemMaterial", "SystemMaterial");
    }

    private static void ConfigureMaterial(ModelBuilder modelBuilder, string entityName, string tableName)
    {
        modelBuilder.Entity(entityName, entity =>
        {
            entity.Property<Guid>("Id").ValueGeneratedNever().HasColumnType("char(36)");
            entity.Property<int>("CampaignId").HasColumnType("int");
            entity.Property<string>("Title").IsRequired().HasColumnType("longtext");
            entity.Property<string>("Description").IsRequired().HasColumnType("longtext");
            entity.Property<string>("TypeKey").IsRequired(false).HasColumnType("longtext");
            entity.Property<string>("Tags").IsRequired().HasColumnType("json");
            entity.Property<bool>("IsPublic").IsRequired().ValueGeneratedOnAdd()
                .HasColumnType("tinyint(1)").HasDefaultValue(false);
            entity.HasKey("Id");
            entity.HasIndex("CampaignId", "IsPublic")
                .HasDatabaseName($"IX_{tableName}_CampaignId_IsPublic");
            entity.ToTable(tableName);
            entity.HasOne("Tdn.Campaigns.Campaigns.Campaign", null).WithMany()
                .HasForeignKey("CampaignId")
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName($"FK_{tableName}_Campaign_CampaignId");
        });
    }
}
