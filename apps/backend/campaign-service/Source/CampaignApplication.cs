using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using System.Text.Json.Serialization;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Configuration;
using Tdn.Campaigns.Http;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Views;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.WorldContent;
using Tdn.Campaigns.Bestiary;
using MongoDB.Driver;
using StackExchange.Redis;
using Tdn.Campaigns.Operations;
using Tdn.Campaigns.Journal;
using Tdn.Campaigns.Calendars;
using Tdn.Campaigns.Calendars.V1;
using Tdn.Campaigns.Persistence.Migrations;
using Tdn.Campaigns.Materials;
using Tdn.Campaigns.Common;

namespace Tdn.Campaigns;

public static class CampaignApplication
{
    public static WebApplication Build(string[] args)
    {
        var builder = WebApplication.CreateBuilder(args);
        var migrationValue = builder.Configuration["Database:ApplyMigrations"];
        var applyMigrations = migrationValue is null || bool.TryParse(migrationValue, out var apply) && apply;
        var defaultImportance = builder.Configuration["Characters:DefaultImportance"] ?? "background";
        var membersCanReadDefinitions = builder.Configuration["Access:MembersCanReadDefinitions"];
        var mongoConnectionString = builder.Configuration["MONGO_CONNECTION_STRING"] ?? string.Empty;
        var mongoDatabase = builder.Configuration["MONGO_DATABASE"] ?? string.Empty;

        builder.Services.AddProblemDetails();
        builder.Services.AddExceptionHandler<CampaignApiExceptionHandler>();
        builder.Services.AddExceptionHandler<CampaignExceptionHandler>();
        builder.Services.AddControllers()
            .AddApplicationPart(typeof(CampaignsController).Assembly)
            .AddJsonOptions(options =>
            {
                options.JsonSerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase;
                options.JsonSerializerOptions.PropertyNameCaseInsensitive = true;
                options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
                options.JsonSerializerOptions.Converters.Add(new FieldSourceJsonConverter());
            })
            .ConfigureApiBehaviorOptions(options =>
            {
                options.InvalidModelStateResponseFactory = context =>
                {
                    var problem = new ValidationProblemDetails(context.ModelState)
                    {
                        Status = StatusCodes.Status400BadRequest,
                        Title = "The request is invalid."
                    };
                    problem.Extensions["code"] = "invalid_request";
                    return new BadRequestObjectResult(problem);
                };
            });

        builder.Services.AddOptions<CampaignDatabaseOptions>()
            .Configure(options =>
            {
                options.ConnectionString = builder.Configuration["MYSQL_CONNECTION_STRING"] ?? string.Empty;
                options.ServerVersion = builder.Configuration["MySql:ServerVersion"] ?? "8.0.36";
                options.ApplyMigrations = applyMigrations;
            })
            .Validate(options => !string.IsNullOrWhiteSpace(options.ConnectionString), "MYSQL_CONNECTION_STRING is required.")
            .Validate(options => Version.TryParse(options.ServerVersion, out _), "MySql:ServerVersion must be a valid version.")
            .Validate(options => migrationValue is null || bool.TryParse(migrationValue, out _), "Database:ApplyMigrations must be a boolean.")
            .ValidateOnStart();

        builder.Services.AddOptions<CharacterCreationOptions>()
            .Configure(options =>
            {
                options.ConnectionString = builder.Configuration["CampaignOperations:ConnectionString"] ?? string.Empty;
                options.KeyPrefix = builder.Configuration["CampaignOperations:KeyPrefix"] ?? "tdn:campaign:character-create:";
                options.Retention = TimeSpan.TryParse(builder.Configuration["CampaignOperations:Retention"], out var retention)
                    ? retention
                    : TimeSpan.FromMinutes(5);
            })
            .Validate(options => !string.IsNullOrWhiteSpace(options.ConnectionString), "CampaignOperations:ConnectionString is required.")
            .Validate(options => !string.IsNullOrWhiteSpace(options.KeyPrefix), "CampaignOperations:KeyPrefix is required.")
            .Validate(options => options.Retention > TimeSpan.Zero, "CampaignOperations:Retention must be positive.")
            .Validate(options => builder.Configuration["CampaignOperations:Retention"] is null || TimeSpan.TryParse(builder.Configuration["CampaignOperations:Retention"], out _), "CampaignOperations:Retention must be a valid duration.")
            .ValidateOnStart();
        builder.Services.AddSingleton<IConnectionMultiplexer>(services =>
            ConnectionMultiplexer.Connect(services.GetRequiredService<IOptions<CharacterCreationOptions>>().Value.ConnectionString));
        builder.Services.AddSingleton(services =>
            new Lazy<IConnectionMultiplexer>(() => services.GetRequiredService<IConnectionMultiplexer>()));

        builder.Services.AddDbContext<CampaignDbContext>((services, options) =>
        {
            var database = services.GetRequiredService<IOptions<CampaignDatabaseOptions>>().Value;
            options.UseCampaignMySql(database.ConnectionString, Version.Parse(database.ServerVersion));
        });
        builder.Services.AddScoped<ICampaignStore, EfCampaignStore>();
        builder.Services.AddScoped<CampaignApplicationService>();
        builder.Services.AddScoped<ICampaignDeletionStore, EfCampaignDeletionStore>();
        builder.Services.AddScoped<ICampaignDeletionCleanup, MongoCampaignDeletionCleanup>();
        builder.Services.AddScoped<CampaignDeletionApplicationService>();
        builder.Services.AddScoped<ICampaignAccess, CampaignAccessService>();
        builder.Services.AddScoped<ICampaignMembershipStore, EfCampaignMembershipStore>();
        builder.Services.AddScoped<CampaignMembershipApplicationService>();
        builder.Services.AddScoped<ICampaignSettingsStore, MongoCampaignSettingsStore>();
        builder.Services.AddScoped(services => new CampaignSettingsApplicationService(
            services.GetRequiredService<ICampaignAccess>(),
            services.GetRequiredService<ICampaignSettingsStore>(),
            services.GetRequiredService<IOptions<SheetOptions>>().Value.MembersCanReadDefinitions));
        builder.Services.AddScoped<ICampaignDefinitionReadAccess>(services =>
            services.GetRequiredService<CampaignSettingsApplicationService>());
        builder.Services.AddScoped<ICampaignCalendarStore, MongoCampaignCalendarStore>();
        builder.Services.AddScoped<CampaignCalendarApplicationService>();
        builder.Services.AddScoped<EfJournalStore>();
        builder.Services.AddScoped<IJournalStore>(services => services.GetRequiredService<EfJournalStore>());
        builder.Services.AddScoped<IJournalCharacterReadStore>(services => services.GetRequiredService<EfJournalStore>());
        builder.Services.AddScoped<IJournalDataStore, MongoJournalDataStore>();
        builder.Services.AddScoped<JournalApplicationService>();
        builder.Services.AddOptions<SheetOptions>()
            .Configure(options =>
            {
                options.DefaultImportance = defaultImportance;
                options.MembersCanReadDefinitions = membersCanReadDefinitions is null || bool.TryParse(membersCanReadDefinitions, out var canRead) && canRead;
            })
            .Validate(options => Enum.TryParse<Importance>(options.DefaultImportance, true, out var importance) && Enum.IsDefined(importance), "Characters:DefaultImportance must be Background, Secondary, or Key.")
            .Validate(settings => membersCanReadDefinitions is null || bool.TryParse(membersCanReadDefinitions, out _), "Access:MembersCanReadDefinitions must be a boolean.")
            .ValidateOnStart();
        builder.Services.AddOptions<MongoOptions>()
            .Configure(options =>
            {
                options.ConnectionString = mongoConnectionString;
                options.Database = mongoDatabase;
            })
            .Validate(options => !string.IsNullOrWhiteSpace(options.ConnectionString), "MONGO_CONNECTION_STRING is required.")
            .Validate(options => !string.IsNullOrWhiteSpace(options.Database), "MONGO_DATABASE is required.")
            .ValidateOnStart();
        builder.Services.AddSingleton<IMongoClient>(services => new MongoClient(services.GetRequiredService<IOptions<MongoOptions>>().Value.ConnectionString));
        builder.Services.AddSingleton<IMongoDatabase>(services => services.GetRequiredService<IMongoClient>().GetDatabase(services.GetRequiredService<IOptions<MongoOptions>>().Value.Database));
        builder.Services.AddScoped<MongoSheetDataStore>();
        builder.Services.AddScoped<ITemplateDataStore>(services => services.GetRequiredService<MongoSheetDataStore>());
        builder.Services.AddScoped<ITemplateReader>(services => services.GetRequiredService<MongoSheetDataStore>());
        builder.Services.AddScoped<ISheetDataStore>(services => services.GetRequiredService<MongoSheetDataStore>());
        builder.Services.AddScoped<IFormulaDataStore>(services => services.GetRequiredService<MongoSheetDataStore>());
        builder.Services.AddScoped<ICharacterSettingsStore>(services => services.GetRequiredService<MongoSheetDataStore>());
        builder.Services.AddScoped<IViewDataStore>(services => services.GetRequiredService<MongoSheetDataStore>());
        builder.Services.AddScoped<IPresentationSettingsStore>(services => services.GetRequiredService<MongoSheetDataStore>());
        builder.Services.AddScoped<MongoContentStore>();
        builder.Services.AddScoped<IContentStore>(services => services.GetRequiredService<MongoContentStore>());
        builder.Services.AddScoped<ICampaignDefinitionStore, EfCampaignDefinitionStore>();
        builder.Services.AddScoped<IFormulaReader, ScopedFormulaReader>();
        builder.Services.AddScoped<ISkillFormulaReferenceReader, EfSkillFormulaReferenceReader>();
        builder.Services.AddScoped<IAppliedModifierProvider, SkillAppliedModifierProvider>();
        builder.Services.AddScoped<TemplateApplicationService>();
        builder.Services.AddScoped<FormulaApplicationService>();
        builder.Services.AddScoped<ComputedSheetService>();
        builder.Services.AddScoped<SheetReadService>();
        builder.Services.AddScoped<SheetEditingService>();
        builder.Services.AddScoped<ViewApplicationService>();
        builder.Services.AddScoped<PresentationApplicationService>();
        builder.Services.AddScoped<ICharacterStore, EfCharacterStore>();
        builder.Services.AddScoped<ICharacterAccess, CharacterAccessService>();
        builder.Services.AddScoped<ICharacterCleanup, MongoCharacterCleanup>();
        builder.Services.AddScoped(services => new CharacterCreation(
            services.GetRequiredService<ICampaignAccess>(),
            services.GetRequiredService<ICharacterSettingsStore>(),
            new CharacterSettings(Enum.Parse<Importance>(
                services.GetRequiredService<IOptions<SheetOptions>>().Value.DefaultImportance,
                ignoreCase: true)),
            services.GetRequiredService<ICharacterStore>()));
        builder.Services.AddScoped<CharacterApplicationService>();
        builder.Services.AddScoped<ICreatureStore, EfCreatureStore>();
        builder.Services.AddScoped<ICreatureAccess, CreatureAccessService>();
        builder.Services.AddScoped<ICreatureGroupCleanup, MongoCreatureGroupCleanup>();
        builder.Services.AddScoped<CreatureApplicationService>();
        builder.Services.AddScoped<IBestiaryGenerationStore, EfBestiaryGenerationStore>();
        builder.Services.AddScoped<IGenerationReceipts, RedisGenerationReceipts>();
        builder.Services.AddScoped<IGenerationInventory, EfBestiaryGenerationInventory>();
        builder.Services.AddScoped(typeof(GenerationCatalog<>));
        builder.Services.AddScoped<BestiaryGenerationService>();
        builder.Services.AddScoped(typeof(ICatalogStore<>), typeof(EfCatalogStore<>));
        builder.Services.AddScoped(typeof(ICharacterCatalogStore<>), typeof(EfCharacterCatalogStore<>));
        builder.Services.AddScoped(typeof(IBestiaryCatalogStore<>), typeof(EfBestiaryCatalogStore<>));
        builder.Services.AddScoped<SkillModifiers>();
        builder.Services.AddScoped<CatalogService<SkillCatalog>>();
        builder.Services.AddScoped(services => new CatalogService<ItemCatalog>(
            services.GetRequiredService<ICampaignAccess>(),
            services.GetRequiredService<ICatalogStore<ItemCatalog>>(),
            services.GetRequiredService<IContentStore>(),
            services.GetRequiredService<ICharacterCatalogStore<ItemCatalog>>(),
            services.GetRequiredService<RedisOperationExecutor>(),
            bestiaryChoices: services.GetRequiredService<IBestiaryCatalogStore<ItemCatalog>>()));
        builder.Services.Configure<WorldContentOptions>(builder.Configuration.GetSection("WorldContent"));
        builder.Services.AddScoped<IMaterialStore, EfMaterialStore>();
        builder.Services.AddScoped<IMaterialSettingsStore, MongoMaterialSettingsStore>();
        builder.Services.AddScoped<MarkdownFiles>();
        builder.Services.AddScoped<IMarkdownFiles>(services => services.GetRequiredService<MarkdownFiles>());
        builder.Services.AddScoped<MaterialApplicationService>();
        builder.Services.AddScoped(typeof(CharacterCatalogService<>));
        builder.Services.AddScoped(typeof(BestiaryCatalogService<>));
        builder.Services.AddScoped(typeof(BestiaryGroupService<>));
        builder.Services.AddScoped(typeof(CatalogGroupService<>));
        builder.Services.AddScoped<RedisOperationExecutor>();
        builder.Services.AddCampaignMigrationRunner();

        var app = builder.Build();
        app.UseExceptionHandler();
        app.MapControllers();
        return app;
    }
}
