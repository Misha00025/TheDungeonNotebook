using System.Text.Json;
using Microsoft.Extensions.Options;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Configuration;
using Tdn.Campaigns.Operations;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Views;

namespace CampaignService.Tests;

public partial class SheetServiceTests
{
    internal static Fixture CreateFixture(bool membersCanReadDefinitions = true)
    {
        var resources = new FakeResourceStore();
        var campaigns = new FakeCampaignStore(resources);
        resources.CampaignStore = campaigns;
        campaigns.SeedCampaign(7);
        campaigns.SeedMember(7, 100, true);
        campaigns.SeedMember(7, 200, false);

        var content = new FakeContentStore();
        var access = new CampaignAccessService(campaigns);
        var settingsStore = new FakeCampaignSettingsStore();
        var settings = new CampaignSettingsApplicationService(access, settingsStore, membersCanReadDefinitions);
        var memberships = new CampaignMembershipApplicationService(access, campaigns);
        var data = new FakeSheetDataStore();
        var files = new FakeMarkdownFiles();
        var formulaReader = new FakeFormulaReader(resources, data);
        var characterAccess = new CharacterAccessService(access, resources);
        var creatureAccess = new CreatureAccessService(access, resources);
        var creation = new CharacterCreation(access, data, new CharacterSettings(Importance.Background), resources);
        var templates = new TemplateApplicationService(settings, access, resources, data, formulaReader);
        var formulas = new FormulaApplicationService(settings, access, resources, data, data, new FakeSkillFormulaReferenceReader(content));
        var characters = new CharacterApplicationService(access, characterAccess, resources, data, data, new FakeCharacterCleanup(data, content, files), creation);
        var creatures = new CreatureApplicationService(access, creatureAccess, resources, data, files, new FakeCreatureGroupCleanup(content));
        var editing = new SheetEditingService(characterAccess, resources, creatureAccess, resources, data, data, files);
        var computed = new ComputedSheetService(formulaReader, new EmptyAppliedModifierProvider());
        var reads = new SheetReadService(characterAccess, creatureAccess, data, data, computed);
        var views = new ViewApplicationService(settings, access, resources, data, data);
        var presentation = new PresentationApplicationService(settings, access, resources, data, views);

        var redis = new CharacterCreationExecutorTests.MemoryRedis();
        var operations = new RedisOperationExecutor(
            new Lazy<StackExchange.Redis.IConnectionMultiplexer>(() => redis.Multiplexer),
            Options.Create(new CharacterCreationOptions
            {
                ConnectionString = "unused",
                KeyPrefix = "test:",
                Retention = TimeSpan.FromMinutes(5)
            }));

        return new Fixture(campaigns, resources, content, templates, formulas, characterAccess, creation, characters,
            creatureAccess, creatures, editing, reads, views, presentation, data, files, formulaReader, operations,
            access, settingsStore, settings, memberships);
    }

    internal static async Task<CharacterMetadata> CreateCharacter(Fixture fixture, CharacterCreate request)
    {
        var created = await fixture.Characters.CreateAsync(Admin, 7, request, default);
        return created.Metadata;
    }

    internal sealed class FakeCampaignStore(FakeResourceStore resources) : ICampaignStore, ICampaignMembershipStore
    {
        private int nextId = 1;
        public List<CampaignMetadata> Campaigns { get; } = [];
        public List<CampaignMember> Members { get; } = [];
        public int CampaignReads { get; private set; }

        public void SeedCampaign(int id)
        {
            var name = $"Campaign {id}";
            Campaigns.Add(new CampaignMetadata(id, name));
            resources.Templates.Add(new TemplateMetadata { CampaignId = id, Name = name });
            nextId = Math.Max(nextId, id + 1);
        }

        public void SeedMember(int campaignId, int userId, bool isAdmin)
        {
            var member = Members.SingleOrDefault(x => x.CampaignId == campaignId && x.UserId == userId);
            if (member is null) Members.Add(new CampaignMember { CampaignId = campaignId, UserId = userId, IsAdmin = isAdmin });
            else member.IsAdmin = isAdmin;
        }

        public void RemoveMember(int campaignId, int userId)
        {
            Members.RemoveAll(x => x.CampaignId == campaignId && x.UserId == userId);
            resources.Assignments.RemoveAll(x => x.CampaignId == campaignId && x.UserId == userId);
        }

        public Task<CampaignAccessSnapshot?> GetAccessSnapshotAsync(int campaignId, int? userId, CancellationToken ct)
        {
            CampaignReads++;
            var campaign = Campaigns.SingleOrDefault(x => x.Id == campaignId);
            return Task.FromResult(campaign is null ? null : new CampaignAccessSnapshot(
                campaign, userId is int id ? Members.SingleOrDefault(x => x.CampaignId == campaignId && x.UserId == id)?.IsAdmin : null));
        }

        public Task<CampaignListResult> ListAsync(CampaignListFilter filter, CancellationToken ct)
        {
            IEnumerable<CampaignMetadata> selected = Campaigns;
            if (filter.SubjectType == SubjectType.User)
                selected = selected.Where(x => Members.Any(m => m.CampaignId == x.Id && m.UserId == filter.SubjectId));
            if (filter.CampaignId is int campaignId) selected = selected.Where(x => x.Id == campaignId);
            if (filter.Search is not null) selected = selected.Where(x => x.Name.Contains(filter.Search, StringComparison.OrdinalIgnoreCase));
            selected = filter.Sort == CampaignSort.Name ? selected.OrderBy(x => x.Name, StringComparer.OrdinalIgnoreCase) : selected.OrderBy(x => x.Id);
            if (filter.Range.Direction == ListDirection.Descending) selected = selected.Reverse();
            var all = selected.ToArray();
            return Task.FromResult(new CampaignListResult(all.Skip(filter.Range.Offset).Take(filter.Range.Limit ?? int.MaxValue).ToArray(), all.Length));
        }

        public Task<CampaignMetadata> CreateAsync(string name, int? administratorUserId, CancellationToken ct)
        {
            var result = new CampaignMetadata(nextId++, name);
            Campaigns.Add(result);
            resources.Templates.Add(new TemplateMetadata { CampaignId = result.Id, Name = name });
            if (administratorUserId is int userId) SeedMember(result.Id, userId, true);
            return Task.FromResult(result);
        }

        public Task<CampaignMetadata?> RenameAsync(int campaignId, string name, CancellationToken ct)
        {
            var index = Campaigns.FindIndex(x => x.Id == campaignId);
            if (index < 0) return Task.FromResult<CampaignMetadata?>(null);
            var result = Campaigns[index] with { Name = name };
            Campaigns[index] = result;
            return Task.FromResult<CampaignMetadata?>(result);
        }

        public Task<IReadOnlyList<CampaignMembership>> ListAsync(int campaignId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<CampaignMembership>>(Members.Where(x => x.CampaignId == campaignId)
                .Select(x => new CampaignMembership(x.UserId, x.IsAdmin)).ToArray());

        public Task<MembershipMutationResult> ChangeAsync(Subject subject, int campaignId, int userId, bool? isAdmin,
            Action<MembershipChangeContext> authorizeAndValidate, CancellationToken ct)
        {
            var campaign = Campaigns.SingleOrDefault(x => x.Id == campaignId);
            var caller = campaign is null ? null : new CampaignAccessSnapshot(campaign,
                subject.Type == SubjectType.User ? Members.SingleOrDefault(x => x.CampaignId == campaignId && x.UserId == subject.Id)?.IsAdmin : null);
            var target = Members.SingleOrDefault(x => x.CampaignId == campaignId && x.UserId == userId);
            authorizeAndValidate(new MembershipChangeContext(caller, target is null ? null : new MembershipTarget(userId, target.IsAdmin),
                Members.Count(x => x.CampaignId == campaignId && x.IsAdmin)));
            if (isAdmin is null)
            {
                RemoveMember(campaignId, userId);
                return Task.FromResult(new MembershipMutationResult(null, false));
            }
            SeedMember(campaignId, userId, isAdmin.Value);
            return Task.FromResult(new MembershipMutationResult(new CampaignMembership(userId, isAdmin.Value), target is null));
        }
    }

    internal sealed class FakeCampaignSettingsStore : ICampaignSettingsStore
    {
        private readonly Dictionary<int, CampaignSettings> settings = [];
        public Task<CampaignSettings?> GetAsync(int campaignId, CancellationToken ct) => Task.FromResult(settings.GetValueOrDefault(campaignId));
        public Task SetMembersCanReadDefinitionsAsync(int campaignId, bool value, CancellationToken ct)
        {
            settings[campaignId] = new CampaignSettings(new CampaignDefinitionAccessSettings(value));
            return Task.CompletedTask;
        }
    }

    internal sealed class FakeContentStore : IContentStore
    {
        private readonly Dictionary<(string Collection, int CampaignId, Guid Id), object> documents = [];
        private readonly Dictionary<(string Collection, int CampaignId, Guid Id), long> revisions = [];
        public int ReadCount { get; private set; }
        public int CreateCount { get; private set; }
        public int ReplaceCount { get; private set; }
        public int WriteCount => CreateCount + ReplaceCount;
        public Exception? CreateFailure { get; set; }
        public Exception? ReplaceFailure { get; set; }
        public T GetData<T>(string collection, int campaignId, Guid id) => ((ContentEnvelope<T>)documents[(collection, campaignId, id)]).Data;
        public bool Contains(string collection, int campaignId, Guid id) => documents.ContainsKey((collection, campaignId, id));
        public int Count(string collection, int campaignId) => documents.Keys.Count(x => x.Collection == collection && x.CampaignId == campaignId);

        public Task<ContentEnvelope<T>?> GetAsync<T>(string collection, int campaignId, Guid resourceId, CancellationToken ct)
        {
            ReadCount++;
            if (!documents.TryGetValue((collection, campaignId, resourceId), out var value))
                return Task.FromResult<ContentEnvelope<T>?>(null);
            return Task.FromResult(ConvertEnvelope<T>(value));
        }

        public Task<IReadOnlyList<ContentEnvelope<T>>> GetManyAsync<T>(string collection, int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken ct)
        {
            ReadCount++;
            var wanted = ids.ToHashSet();
            return Task.FromResult<IReadOnlyList<ContentEnvelope<T>>>(documents
                .Where(x => x.Key.Collection == collection && x.Key.CampaignId == campaignId && wanted.Contains(x.Key.Id))
                .Select(x => ConvertEnvelope<T>(x.Value)!).ToArray());
        }

        public Task<IReadOnlyList<ContentEnvelope<T>>> ListAsync<T>(string collection, int campaignId, CancellationToken ct)
        {
            ReadCount++;
            return Task.FromResult<IReadOnlyList<ContentEnvelope<T>>>(documents
                .Where(x => x.Key.Collection == collection && x.Key.CampaignId == campaignId)
                .Select(x => ConvertEnvelope<T>(x.Value)!).ToArray());
        }

        public Task<ContentEnvelope<T>> CreateAsync<T>(string collection, int campaignId, Guid resourceId, T data, CancellationToken ct)
        {
            CreateCount++;
            if (CreateFailure is not null) throw CreateFailure;
            var key = (collection, campaignId, resourceId);
            if (documents.ContainsKey(key)) throw new ContentAlreadyPreparedException();
            var envelope = new ContentEnvelope<T>(campaignId, resourceId, 1, data);
            documents.Add(key, envelope);
            revisions.Add(key, 1);
            return Task.FromResult(envelope);
        }

        public Task<ContentEnvelope<T>?> ReplaceAsync<T>(string collection, int campaignId, Guid resourceId, long expectedRevision, T data, CancellationToken ct)
        {
            ReplaceCount++;
            if (ReplaceFailure is not null) throw ReplaceFailure;
            var key = (collection, campaignId, resourceId);
            if (!documents.ContainsKey(key) || revisions[key] != expectedRevision) return Task.FromResult<ContentEnvelope<T>?>(null);
            var envelope = new ContentEnvelope<T>(campaignId, resourceId, expectedRevision + 1, data);
            documents[key] = envelope;
            revisions[key] = envelope.ContentRevision;
            return Task.FromResult<ContentEnvelope<T>?>(envelope);
        }

        public Task<bool> DeleteAsync(string collection, int campaignId, Guid resourceId, long expectedRevision, CancellationToken ct)
        {
            var key = (collection, campaignId, resourceId);
            if (!documents.ContainsKey(key) || revisions[key] != expectedRevision) return Task.FromResult(false);
            documents.Remove(key);
            revisions.Remove(key);
            return Task.FromResult(true);
        }

        public Task DeleteCampaignAsync(int campaignId, CancellationToken ct)
        {
            foreach (var key in documents.Keys.Where(x => x.CampaignId == campaignId).ToArray())
            {
                documents.Remove(key);
                revisions.Remove(key);
            }
            return Task.CompletedTask;
        }

        private static ContentEnvelope<T>? ConvertEnvelope<T>(object value)
        {
            if (value is ContentEnvelope<T> typed) return typed;
            if (typeof(T) != typeof(object)) return (ContentEnvelope<T>)value;
            dynamic stored = value;
            var envelope = new ContentEnvelope<object>(stored.CampaignId, stored.ResourceId, stored.ContentRevision, stored.Data);
            return (ContentEnvelope<T>)(object)envelope;
        }
    }
}

internal sealed class FakeResourceStore : ICampaignDefinitionStore, ICampaignDefinitionTransaction, ICharacterStore, ICreatureStore
{
    public SheetServiceTests.FakeCampaignStore? CampaignStore { get; set; }
    public List<TemplateMetadata> Templates { get; } = [];
    public List<FormulaMetadata> Formulas { get; } = [];
    public List<ViewMetadata> Views { get; } = [];
    public List<CharacterMetadata> Characters { get; } = [];
    public List<CharacterAssignment> Assignments { get; } = [];
    public List<BestiaryCreature> Creatures { get; } = [];
    public Exception? FormulaCreateFailure { get; set; }
    public int FormulaCreateAttempts { get; private set; }
    public int CharacterCreates { get; private set; }
    public Exception? ViewCreateFailure { get; set; }
    public int ViewCreates { get; private set; }
    public Func<int, Guid, CharacterDeleteResult>? DeleteCharacterDependents { get; set; }

    public void DeleteCampaign(int campaignId)
    {
        Templates.RemoveAll(x => x.CampaignId == campaignId);
        Characters.RemoveAll(x => x.CampaignId == campaignId);
        Assignments.RemoveAll(x => x.CampaignId == campaignId);
        Formulas.RemoveAll(x => x.CampaignId == campaignId);
        Views.RemoveAll(x => x.CampaignId == campaignId);
        Creatures.RemoveAll(x => x.CampaignId == campaignId);
    }

    public Task<TResult> WithCampaignGuardAsync<TResult>(int campaignId, bool exclusive,
        Func<ICampaignDefinitionTransaction, CancellationToken, Task<TResult>> operation, CancellationToken ct) =>
        Campaigns.Contains(campaignId)
            ? operation(this, ct)
            : Task.FromException<TResult>(NotFound());

    public Task<TResult> WithCampaignGuardAsync<TResult>(int campaignId, Func<CancellationToken, Task<TResult>> operation, CancellationToken ct) =>
        Campaigns.Contains(campaignId) ? operation(ct) : Task.FromException<TResult>(NotFound());

    public Task<TemplateMetadata?> GetTemplateMetadataAsync(int campaignId, CancellationToken ct) =>
        Task.FromResult(Templates.SingleOrDefault(x => x.CampaignId == campaignId));

    public Task<FormulaMetadata?> GetFormulaMetadataAsync(int campaignId, Guid id, CancellationToken ct) =>
        Task.FromResult(Formulas.SingleOrDefault(x => x.CampaignId == campaignId && x.Id == id));
    public Task<ViewMetadata?> GetViewMetadataAsync(int campaignId, Guid id, CancellationToken ct) =>
        Task.FromResult(Views.SingleOrDefault(x => x.CampaignId == campaignId && x.Id == id));

    public Task<NamedListPage<FormulaMetadata>> ListFormulaMetadataAsync(int campaignId, NamedListFilter filter, CancellationToken ct) =>
        Task.FromResult(Page(Formulas.Where(x => x.CampaignId == campaignId), filter, x => x.Name, x => x.Id));
    public Task<NamedListPage<ViewMetadata>> ListViewMetadataAsync(int campaignId, NamedListFilter filter, CancellationToken ct) =>
        Task.FromResult(Page(Views.Where(x => x.CampaignId == campaignId), filter, x => x.Name, x => x.Id));

    public Task<bool> LockTemplateAsync(int campaignId, bool exclusive, CancellationToken ct) =>
        Task.FromResult(Templates.Any(x => x.CampaignId == campaignId));
    public Task<IReadOnlySet<Guid>> LockFormulasAsync(int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken ct) =>
        Task.FromResult<IReadOnlySet<Guid>>(Formulas.Where(x => x.CampaignId == campaignId && ids.Contains(x.Id)).Select(x => x.Id).ToHashSet());
    public Task<bool> LockViewAsync(int campaignId, Guid id, CancellationToken ct) =>
        Task.FromResult(Views.Any(x => x.CampaignId == campaignId && x.Id == id));
    public Task<bool> AreViewsOwnedAsync(int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken ct) =>
        Task.FromResult(ids.All(id => Views.Any(x => x.CampaignId == campaignId && x.Id == id)));

    public void AddView(ViewMetadata metadata)
    {
        ViewCreates++;
        if (ViewCreateFailure is not null) throw ViewCreateFailure;
        if (Views.Any(x => x.CampaignId == metadata.CampaignId && x.Id == metadata.Id)) throw new DuplicateResourceException();
        Views.Add(metadata);
    }
    public void RemoveView(ViewMetadata metadata) => Views.Remove(metadata);
    public void AddFormula(FormulaMetadata metadata)
    {
        FormulaCreateAttempts++;
        if (FormulaCreateFailure is not null) throw FormulaCreateFailure;
        if (Formulas.Any(x => x.CampaignId == metadata.CampaignId && x.Id == metadata.Id)) throw new DuplicateResourceException();
        Formulas.Add(metadata);
    }
    public void RemoveFormula(FormulaMetadata metadata) => Formulas.Remove(metadata);

    Task<NamedListPage<CharacterMetadata>> ICharacterStore.ListAsync(int campaignId, int? userId, Importance? importance, NamedListFilter filter, CancellationToken ct)
    {
        var records = Characters.Where(x => x.CampaignId == campaignId &&
            (userId is null || Assignments.Any(a => a.CampaignId == campaignId && a.CharacterId == x.Id && a.UserId == userId)) &&
            (importance is null || x.Importance == importance));
        return Task.FromResult(Page(records, filter, x => x.Name, x => x.Id));
    }
    Task<CharacterMetadata?> ICharacterStore.GetAsync(int campaignId, Guid id, CancellationToken ct) =>
        Task.FromResult(Characters.SingleOrDefault(x => x.CampaignId == campaignId && x.Id == id));
    Task<NamedListPage<BestiaryCreature>> ICreatureStore.ListAsync(int campaignId, NamedListFilter filter, CancellationToken ct) =>
        Task.FromResult(Page(Creatures.Where(x => x.CampaignId == campaignId), filter, x => x.Name, x => x.Id));
    Task<BestiaryCreature?> ICreatureStore.GetAsync(int campaignId, Guid id, CancellationToken ct) =>
        Task.FromResult(Creatures.SingleOrDefault(x => x.CampaignId == campaignId && x.Id == id));

    Task<CharacterGrant?> ICharacterStore.GetAssignmentAsync(int campaignId, Guid characterId, int userId, CancellationToken ct) =>
        Task.FromResult(Assignments.Where(x => x.CampaignId == campaignId && x.CharacterId == characterId && x.UserId == userId)
            .Select(x => (CharacterGrant?)new CharacterGrant(x.UserId, x.CanWrite)).SingleOrDefault());
    Task<IReadOnlyList<CharacterGrant>> ICharacterStore.ListAssignmentsAsync(int campaignId, Guid characterId, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<CharacterGrant>>(Assignments.Where(x => x.CampaignId == campaignId && x.CharacterId == characterId)
            .Select(x => new CharacterGrant(x.UserId, x.CanWrite)).ToArray());

    public void Add(CharacterMetadata metadata)
    {
        CharacterCreates++;
        if (Characters.Any(x => x.Id == metadata.Id)) throw new DuplicateResourceException();
        Characters.Add(metadata);
    }
    void ICreatureStore.Add(BestiaryCreature metadata)
    {
        if (Creatures.Any(x => x.Id == metadata.Id)) throw new DuplicateResourceException();
        Creatures.Add(metadata);
    }

    public Task<TResult> WithCharacterLockAsync<TResult>(int campaignId, Guid characterId, bool lockTemplate,
        Func<CancellationToken, Task<TResult>> operation, CancellationToken ct) =>
        Characters.Any(x => x.CampaignId == campaignId && x.Id == characterId) ? operation(ct) : Task.FromException<TResult>(NotFound());
    public Task<TResult> WithCreatureLockAsync<TResult>(int campaignId, Guid creatureId, bool lockTemplate,
        Func<CancellationToken, Task<TResult>> operation, CancellationToken ct) =>
        Creatures.Any(x => x.CampaignId == campaignId && x.Id == creatureId) ? operation(ct) : Task.FromException<TResult>(NotFound());

    public async Task<CharacterAssignmentResult> PutAssignmentAsync(int campaignId, Guid characterId, int userId, bool canWrite,
        Func<CancellationToken, Task> authorize, CancellationToken ct)
    {
        await authorize(ct);
        RequireAssignmentOwner(campaignId, characterId, userId);
        var row = Assignments.SingleOrDefault(x => x.CampaignId == campaignId && x.CharacterId == characterId && x.UserId == userId);
        var created = row is null;
        if (row is null)
        {
            row = new CharacterAssignment { CampaignId = campaignId, CharacterId = characterId, UserId = userId };
            Assignments.Add(row);
        }
        row.CanWrite = canWrite;
        return new CharacterAssignmentResult(new CharacterGrant(userId, canWrite), created);
    }

    public async Task DeleteAssignmentAsync(int campaignId, Guid characterId, int userId, Func<CancellationToken, Task> authorize, CancellationToken ct)
    {
        await authorize(ct);
        RequireAssignmentOwner(campaignId, characterId, userId);
        if (Assignments.RemoveAll(x => x.CampaignId == campaignId && x.CharacterId == characterId && x.UserId == userId) == 0)
            throw NotFound();
    }

    public async Task<CharacterDeleteResult> DeleteCharacterAsync(int campaignId, Guid characterId, Func<CancellationToken, Task> authorize, CancellationToken ct)
    {
        await authorize(ct);
        var character = Characters.SingleOrDefault(x => x.CampaignId == campaignId && x.Id == characterId) ?? throw NotFound();
        var result = DeleteCharacterDependents?.Invoke(campaignId, characterId) ?? new CharacterDeleteResult(characterId, [], []);
        Assignments.RemoveAll(x => x.CampaignId == campaignId && x.CharacterId == characterId);
        Characters.Remove(character);
        return result;
    }

    public Task DeleteAsync(BestiaryCreature creature, CancellationToken ct)
    {
        Creatures.Remove(creature);
        return Task.CompletedTask;
    }

    private IEnumerable<int> Campaigns => Templates.Select(x => x.CampaignId);
    private void RequireAssignmentOwner(int campaignId, Guid characterId, int userId)
    {
        if (CampaignStore?.Members.Any(x => x.CampaignId == campaignId && x.UserId == userId) != true ||
            Characters.All(x => x.CampaignId != campaignId || x.Id != characterId))
            throw NotFound();
    }
    private static ApplicationFailureException NotFound() => new(ApplicationFailureCategory.NotFound, "not_found", "Not found.");
    private static NamedListPage<T> Page<T>(IEnumerable<T> items, NamedListFilter filter, Func<T, string> name, Func<T, Guid> id)
    {
        var selected = filter.Search is null ? items : items.Where(x => name(x).Contains(filter.Search, StringComparison.OrdinalIgnoreCase));
        selected = filter.SortById ? selected.OrderBy(id) : selected.OrderBy(name, StringComparer.OrdinalIgnoreCase).ThenBy(id);
        if (filter.Range.Direction == ListDirection.Descending) selected = selected.Reverse();
        var all = selected.ToArray();
        return new NamedListPage<T>(all.Skip(filter.Range.Offset).Take(filter.Range.Limit ?? int.MaxValue).ToArray(), all.Length);
    }
}

internal sealed class FakeSheetDataStore :
    ITemplateDataStore, ISheetDataStore, IFormulaDataStore, ICharacterSettingsStore, IViewDataStore, IPresentationSettingsStore
{
    public Dictionary<int, TemplateData> Templates { get; } = [];
    public Dictionary<Guid, CharacterData> Characters { get; } = [];
    public Dictionary<Guid, CreatureData> Creatures { get; } = [];
    public Dictionary<Guid, FormulaContent> Formulas { get; } = [];
    public Dictionary<int, CharacterSettings> CharacterSettings { get; } = [];
    public Dictionary<Guid, ViewData> Views { get; } = [];
    public Dictionary<int, PresentationSettings> Presentation { get; } = [];
    public int Reads { get; private set; }
    public int Writes { get; private set; }
    public Exception? WriteFailure { get; set; }
    public TemplateData GetTemplate(int campaignId) => Templates.GetValueOrDefault(campaignId, TemplateData.Empty);
    public CharacterData GetCharacter(Guid id) => Characters.GetValueOrDefault(id, CharacterData.Empty);
    public CreatureData GetCreature(Guid id) => Creatures.GetValueOrDefault(id, CreatureData.Empty);

    public Task<TemplateData> GetTemplateAsync(int campaignId, CancellationToken ct) { Reads++; return Task.FromResult(GetTemplate(campaignId)); }
    public Task SetTemplateAsync(int campaignId, TemplateData data, CancellationToken ct) { Write(); Templates[campaignId] = data; return Task.CompletedTask; }
    public Task<CharacterData> GetCharacterAsync(Guid id, CancellationToken ct) { Reads++; return Task.FromResult(GetCharacter(id)); }
    public Task<CreatureData> GetCreatureAsync(Guid id, CancellationToken ct) { Reads++; return Task.FromResult(GetCreature(id)); }
    public Task ChangeCharacterAsync(Guid id, IReadOnlyList<PreparedFieldChange> changes, CancellationToken ct)
    {
        Write();
        var existed = Characters.ContainsKey(id);
        var values = GetCharacter(id).BaseValues.ToList();
        foreach (var change in changes)
        {
            var index = values.FindIndex(x => x.Key == change.Key);
            if (change.Value is null)
            {
                if (index >= 0) values.RemoveAt(index);
            }
            else if (index >= 0) values[index] = change.Value;
            else values.Add(change.Value);
        }
        if (existed || changes.Any(x => x.Value is not null)) Characters[id] = new CharacterData(values.ToArray());
        return Task.CompletedTask;
    }
    public Task ChangeCreatureAsync(Guid id, IReadOnlyList<PreparedFieldChange> changes, CancellationToken ct)
    {
        Write();
        var existed = Creatures.ContainsKey(id);
        var current = GetCreature(id);
        var values = current.BaseValues.ToList();
        var ranges = current.BaseRanges.ToList();
        foreach (var change in changes)
        {
            var valueIndex = values.FindIndex(x => x.Key == change.Key);
            var rangeIndex = ranges.FindIndex(x => x.Key == change.Key);
            if (change.Value is not null)
            {
                if (valueIndex >= 0) values[valueIndex] = change.Value;
                else values.Add(change.Value);
                if (rangeIndex >= 0) ranges.RemoveAt(rangeIndex);
            }
            else if (change.Range is not null)
            {
                if (rangeIndex >= 0) ranges[rangeIndex] = change.Range;
                else ranges.Add(change.Range);
                if (valueIndex >= 0) values.RemoveAt(valueIndex);
            }
            else
            {
                if (valueIndex >= 0) values.RemoveAt(valueIndex);
                if (rangeIndex >= 0) ranges.RemoveAt(rangeIndex);
            }
        }
        if (existed || changes.Any(x => x.Value is not null || x.Range is not null))
            Creatures[id] = new CreatureData(values.ToArray(), ranges.ToArray());
        return Task.CompletedTask;
    }
    public Task InsertCharacterAsync(Guid id, CharacterData data, CancellationToken ct) { Write(); Characters.Add(id, data); return Task.CompletedTask; }
    public Task DeleteCharacterAsync(Guid id, CancellationToken ct) { Write(); Characters.Remove(id); return Task.CompletedTask; }
    public Task DeleteCreatureAsync(Guid id, CancellationToken ct) { Write(); Creatures.Remove(id); return Task.CompletedTask; }
    public Task<FormulaContent> GetFormulaAsync(Guid id, CancellationToken ct)
    {
        Reads++;
        return Task.FromResult(Formulas.TryGetValue(id, out var value)
            ? value
            : throw new SheetStoreException(unavailable: true));
    }
    public Task InsertFormulaAsync(Guid id, FormulaContent data, CancellationToken ct) { Write(); Formulas.Add(id, data); return Task.CompletedTask; }
    public Task SetFormulaAsync(Guid id, FormulaContent data, CancellationToken ct) { Write(); Formulas[id] = data; return Task.CompletedTask; }
    public Task DeleteFormulaAsync(Guid id, CancellationToken ct) { Write(); Formulas.Remove(id); return Task.CompletedTask; }
    public Task<CharacterSettings?> GetCharacterSettingsAsync(int campaignId, CancellationToken ct) { Reads++; return Task.FromResult(CharacterSettings.GetValueOrDefault(campaignId)); }
    public Task SetCharacterSettingsAsync(int campaignId, CharacterSettings settings, CancellationToken ct) { Write(); CharacterSettings[campaignId] = settings; return Task.CompletedTask; }
    public Task<ViewData> GetViewAsync(Guid id, CancellationToken ct) { Reads++; return Task.FromResult(Views.GetValueOrDefault(id, ViewData.Empty)); }
    public Task SetViewAsync(Guid id, ViewData data, CancellationToken ct) { Write(); Views[id] = data; return Task.CompletedTask; }
    public Task DeleteViewAsync(Guid id, CancellationToken ct) { Write(); Views.Remove(id); return Task.CompletedTask; }
    public Task<PresentationSettings?> GetPresentationAsync(int campaignId, CancellationToken ct) { Reads++; return Task.FromResult(Presentation.GetValueOrDefault(campaignId)); }
    public Task SetPresentationAsync(int campaignId, PresentationSettings settings, CancellationToken ct) { Write(); Presentation[campaignId] = settings; return Task.CompletedTask; }
    private void Write() { Writes++; if (WriteFailure is not null) throw WriteFailure; }
}

internal sealed class FakeFormulaReader(FakeResourceStore resources, FakeSheetDataStore data) : IFormulaReader
{
    public async Task<IReadOnlyDictionary<Guid, FormulaContent>> ReadAsync(int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken ct)
    {
        var owned = resources.Formulas.Where(x => x.CampaignId == campaignId && ids.Contains(x.Id));
        var result = new Dictionary<Guid, FormulaContent>();
        foreach (var formula in owned)
            result.Add(formula.Id, await data.GetFormulaAsync(formula.Id, ct));
        return result;
    }
}

internal sealed class FakeSkillFormulaReferenceReader(SheetServiceTests.FakeContentStore content) : ISkillFormulaReferenceReader
{
    public Task<bool> IsFormulaReferencedAsync(int campaignId, Guid formulaId, CancellationToken ct)
    {
        var skillContents = content.ListAsync<CatalogContent>(SkillCatalog.ContentsCollection, campaignId, ct);
        return IsReferencedAsync(skillContents, formulaId);
    }
    private static async Task<bool> IsReferencedAsync(Task<IReadOnlyList<ContentEnvelope<CatalogContent>>> task, Guid formulaId) =>
        (await task).Any(x => x.Data.SkillActivation?.Modifiers.Any(m => m.FormulaId == formulaId) == true);
}

internal sealed class EmptyAppliedModifierProvider : IAppliedModifierProvider
{
    public Task<IReadOnlyList<AppliedModifier>> GetAppliedModifiersAsync(int campaignId, Guid characterId, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<AppliedModifier>>([]);
}

internal sealed class FakeCharacterCleanup(FakeSheetDataStore data, SheetServiceTests.FakeContentStore content, FakeMarkdownFiles files) : ICharacterCleanup
{
    public Task DeleteCharacterDataAsync(Guid id, CancellationToken ct) => data.DeleteCharacterAsync(id, ct);
    public Task DeleteCharacterPageAsync(int campaignId, Guid id, CancellationToken ct) => files.DeleteAsync(new MarkdownPage(campaignId, id, MarkdownOwner.Character), ct);
    public Task DeleteItemContentsAsync(int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken ct) => Delete(ItemCatalog.CharacterContentsCollection, campaignId, ids, ct);
    public Task DeleteSkillContentsAsync(int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken ct) => Delete(SkillCatalog.CharacterContentsCollection, campaignId, ids, ct);
    private async Task Delete(string collection, int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken ct)
    {
        foreach (var document in await content.GetManyAsync<object>(collection, campaignId, ids, ct))
            await content.DeleteAsync(collection, campaignId, document.ResourceId, document.ContentRevision, ct);
    }
}

internal sealed class FakeCreatureGroupCleanup(SheetServiceTests.FakeContentStore content) : ICreatureGroupCleanup
{
    public Task DeleteItemGroupsAsync(int campaignId, Guid creatureId, CancellationToken ct) =>
        Delete("bestiaryItemGroups", campaignId, creatureId, ct);
    public Task DeleteSkillGroupsAsync(int campaignId, Guid creatureId, CancellationToken ct) =>
        Delete("bestiarySkillGroups", campaignId, creatureId, ct);
    private async Task Delete(string collection, int campaignId, Guid creatureId, CancellationToken ct)
    {
        foreach (var item in await content.GetManyAsync<object>(collection, campaignId, [creatureId], ct))
            await content.DeleteAsync(collection, campaignId, item.ResourceId, item.ContentRevision, ct);
    }
}

internal sealed class FakeMarkdownFiles : IMarkdownFiles
{
    private readonly Dictionary<MarkdownPage, byte[]> files = [];
    public Task<byte[]> ReadAsync(MarkdownPage page, CancellationToken ct) =>
        Task.FromResult(files.TryGetValue(page, out var value) ? value.ToArray() : []);
    public Task<IMarkdownStage> PrepareAsync(MarkdownPage page, byte[] content, CancellationToken ct) =>
        Task.FromResult<IMarkdownStage>(new Stage(this, page, content.ToArray()));
    public Task DeleteAsync(MarkdownPage page, CancellationToken ct) { files.Remove(page); return Task.CompletedTask; }
    private sealed class Stage(FakeMarkdownFiles owner, MarkdownPage page, byte[] bytes) : IMarkdownStage
    {
        public void Publish(bool overwrite = true)
        {
            if (overwrite || !owner.files.ContainsKey(page)) owner.files[page] = bytes;
        }
        public void Dispose() { }
    }
}
