using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Calendars;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Http;
using Tdn.Campaigns.Journal;
using Tdn.Campaigns.Sheets;

namespace CampaignService.Tests;

public sealed class JournalServiceTests
{
    [Fact]
    public void QuestAndPromiseKeepIndependentClosedState()
    {
        var quest = JournalRecord.Create(
            Guid.NewGuid(), 7, null, JournalKind.Quest,
            "Deliver letter", closed: false);
        var promise = JournalRecord.Create(
            Guid.NewGuid(), 7, null, JournalKind.Promise,
            "Repay debt", closed: true);

        Assert.False(quest.Closed);
        Assert.True(promise.Closed);
        quest.SetClosed(true);
        Assert.True(quest.Closed);
        Assert.True(promise.Closed);
        promise.SetClosed(false);
        Assert.True(quest.Closed);
        Assert.False(promise.Closed);
    }

    [Fact]
    public async Task ReadJournalAuthorsReturnsPlayerIdAndNullForGm()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var character = await SheetServiceTests.CreateCharacter(fixture, new CharacterCreateRequest
        {
            RequestId = Guid.NewGuid(),
            Name = "Iva"
        });
        await fixture.Sheets.UpsertAssignmentAsync(
            new Subject(SubjectType.Admin, 1),
            7,
            character.Id,
            200,
            new AssignmentRequest { CanWrite = true, ExpectedRevision = 0 },
            default);

        var journal = new JournalApplicationService(
            fixture.Access,
            new FakeJournalStore(),
            new FakeJournalCharacterReadStore(fixture.Resources),
            new FakeJournalDataStore(),
            new FakeCampaignCalendarStore(7, null));
        var participant = Participant("first", ("characterId", Text(character.Id.ToString())));
        var playerRecord = await journal.CreateAsync(
            new Subject(SubjectType.User, 200),
            7,
            Fields(
                ("kind", Text("quest")),
                ("title", Text("Player record")),
                ("participants", Array(participant))),
            default);
        var gmRecord = await journal.CreateAsync(
            new Subject(SubjectType.User, 100),
            7,
            Fields(
                ("kind", Text("quest")),
                ("title", Text("GM record")),
                ("participants", Array(participant))),
            default);

        var controller = new JournalController(journal)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };
        controller.HttpContext.Request.Headers["X-Subject"] = "{\"type\":\"user\",\"id\":200}";

        async Task<JsonElement> ReadAsync(Guid recordId)
        {
            var action = await controller.Get(7, recordId, default);
            var result = Assert.IsType<OkObjectResult>(action.Result);
            return JsonSerializer.SerializeToElement(result.Value, JsonSerializerOptions.Web);
        }

        var playerView = await ReadAsync(playerRecord.Metadata.Id);
        var gmView = await ReadAsync(gmRecord.Metadata.Id);

        Assert.Equal(200, playerView.GetProperty("authorId").GetInt32());
        Assert.Equal(JsonValueKind.Null, gmView.GetProperty("authorId").ValueKind);
    }

    [Fact]
    public async Task PreserveLinkedParticipant()
    {
        var fixture = SheetServiceTests.CreateFixture();
        fixture.Campaigns.SeedMember(7, 201, false);
        fixture.Resources.SeedMember(7, 201);
        var iva = await SheetServiceTests.CreateCharacter(fixture, new CharacterCreateRequest { RequestId = Guid.NewGuid(), Name = "Iva" });
        var ren = await SheetServiceTests.CreateCharacter(fixture, new CharacterCreateRequest { RequestId = Guid.NewGuid(), Name = "Ren" });
        await fixture.Sheets.UpsertAssignmentAsync(new Subject(SubjectType.Admin, 1), 7, iva.Id, 200,
            new AssignmentRequest { CanWrite = true, ExpectedRevision = 0 }, default);
        await fixture.Sheets.UpsertAssignmentAsync(new Subject(SubjectType.Admin, 1), 7, ren.Id, 201,
            new AssignmentRequest { CanWrite = true, ExpectedRevision = 0 }, default);

        var store = new FakeJournalStore();
        var data = new FakeJournalDataStore();
        var journal = new JournalApplicationService(
            fixture.Access,
            store,
            new FakeJournalCharacterReadStore(fixture.Resources),
            data,
            new FakeCampaignCalendarStore(7, null));
        var gm = new Subject(SubjectType.Admin, 1);
        var ivaPlayer = new Subject(SubjectType.User, 200);
        var renPlayer = new Subject(SubjectType.User, 201);
        var created = await journal.CreateAsync(ivaPlayer, 7, Fields(
            ("kind", Text("quest")),
            ("title", Text("Deliver a letter")),
            ("participants", Array(
                Participant("first", ("characterId", Text(iva.Id.ToString()))),
                Participant("second", ("name", Text("Ren")))))), default);
        Assert.Equal(string.Empty, created.Description);

        var replaced = await journal.ReplaceSideAsync(
            gm, 7, created.Metadata.Id, "second",
            [Participant(("characterId", Text(ren.Id.ToString())))], default);
        Assert.False(replaced.ScopeLost);
        Assert.Equal(iva.Id, Assert.Single(replaced.Metadata!.Participants, x => x.Side == "first").CharacterId);
        Assert.Equal(ren.Id, Assert.Single(replaced.Metadata.Participants, x => x.Side == "second").CharacterId);

        var ivaView = await journal.GetAsync(ivaPlayer, 7, created.Metadata.Id, default);
        var hiddenRen = Assert.Single(ivaView.Metadata.Participants, x => x.Side == "second");
        Assert.Equal("Ren", hiddenRen.Name);
        Assert.Null(hiddenRen.CharacterId);
        Assert.True(hiddenRen.Restricted);
        Assert.True(ivaView.Metadata.CanManage);

        var changedData = await journal.PatchDataAsync(
            ivaPlayer, 7, created.Metadata.Id,
            Fields(("description", Text("Meet at dawn."))), default);
        Assert.Equal("Meet at dawn.", changedData.Description);
        await AssertFailure(ApplicationFailureCategory.Forbidden, "journal_write_denied", () =>
            journal.PutDataAsync(renPlayer, 7, created.Metadata.Id,
                Fields(("description", Text("Unauthorized edit."))), default));

        var ivaAfterEdit = await journal.GetAsync(ivaPlayer, 7, created.Metadata.Id, default);
        Assert.Equal("Meet at dawn.", ivaAfterEdit.Description);
        Assert.Null(Assert.Single(ivaAfterEdit.Metadata.Participants, x => x.Side == "second").CharacterId);
        var renView = await journal.GetAsync(renPlayer, 7, created.Metadata.Id, default);
        Assert.Equal("Meet at dawn.", renView.Description);
        Assert.Equal(ren.Id, Assert.Single(renView.Metadata.Participants, x => x.Side == "second").CharacterId);
        Assert.False(renView.Metadata.CanManage);
    }

    private static WritableFields Fields(params (string Name, WritableFieldValue Value)[] fields) =>
        new(fields.ToDictionary(x => x.Name, x => x.Value));

    private static WritableFieldValue Text(string value) =>
        new(WritableFieldValueKind.String, StringValue: value);

    private static WritableFieldValue Object(params (string Name, WritableFieldValue Value)[] fields) =>
        new(WritableFieldValueKind.Object, ObjectValue: fields.ToDictionary(x => x.Name, x => x.Value));

    private static WritableFieldValue Array(params WritableFieldValue[] values) =>
        new(WritableFieldValueKind.Array, ArrayValue: values);

    private static WritableFieldValue Participant(string side, (string Name, WritableFieldValue Value) identity) =>
        Object(("side", Text(side)), identity);

    private static WritableFieldValue Participant((string Name, WritableFieldValue Value) identity) =>
        Object(identity);

    private static async Task AssertFailure(
        ApplicationFailureCategory category,
        string code,
        Func<Task> action)
    {
        var exception = await Assert.ThrowsAsync<ApplicationFailureException>(action);
        Assert.Equal(category, exception.Category);
        Assert.Equal(code, exception.Code);
    }

    internal sealed class FakeJournalStore : IJournalStore
    {
        private readonly Dictionary<Guid, JournalRecord> records = [];
        private readonly Dictionary<Guid, List<JournalParticipant>> participants = [];

        public void Seed(JournalRecord record, IReadOnlyList<JournalParticipant> links)
        {
            records.Add(record.Id, record);
            participants.Add(record.Id, links.ToList());
        }

        public Task<JournalListPage> ListAsync(JournalListFilter filter, CancellationToken cancellationToken) =>
            throw new NotSupportedException();

        public Task<JournalRecord?> GetAsync(int campaignId, Guid recordId, CancellationToken cancellationToken) =>
            Task.FromResult(records.TryGetValue(recordId, out var record) && record.CampaignId == campaignId ? record : null);

        public Task<IReadOnlyList<JournalParticipant>> GetParticipantsAsync(
            int campaignId,
            IReadOnlyCollection<Guid> recordIds,
            CancellationToken cancellationToken)
        {
            var ids = recordIds.ToHashSet();
            return Task.FromResult<IReadOnlyList<JournalParticipant>>(participants
                .Where(x => ids.Contains(x.Key) && records[x.Key].CampaignId == campaignId)
                .SelectMany(x => x.Value)
                .ToArray());
        }

        public Task<JournalRecordSnapshot> CreateAsync(
            JournalRecord record,
            IReadOnlyList<JournalParticipant> links,
            CancellationToken cancellationToken)
        {
            Seed(record, links);
            return Task.FromResult(new JournalRecordSnapshot(record, links));
        }

        public async Task<JournalRecordSnapshot?> UpdateMetadataAsync(
            int campaignId,
            Guid recordId,
            Func<JournalRecord, IReadOnlyList<JournalParticipant>, CancellationToken, Task> validateAndChange,
            CancellationToken cancellationToken)
        {
            if (await GetAsync(campaignId, recordId, cancellationToken) is not { } record)
                return null;
            var links = participants[recordId];
            await validateAndChange(record, links, cancellationToken);
            return new JournalRecordSnapshot(record, links.ToArray());
        }

        public async Task<JournalRecordSnapshot?> ReplaceSideAsync(
            int campaignId,
            Guid recordId,
            JournalSide side,
            IReadOnlyList<JournalParticipant> replacements,
            Func<JournalRecord, IReadOnlyList<JournalParticipant>, CancellationToken, Task> validate,
            CancellationToken cancellationToken)
        {
            if (await GetAsync(campaignId, recordId, cancellationToken) is not { } record)
                return null;
            var links = participants[recordId];
            await validate(record, links, cancellationToken);
            var updated = links.Where(x => x.Side != side).Concat(replacements).ToList();
            participants[recordId] = updated;
            return new JournalRecordSnapshot(record, updated.ToArray());
        }

        public Task<bool> DeleteAsync(
            int campaignId,
            Guid recordId,
            Func<JournalRecord, IReadOnlyList<JournalParticipant>, CancellationToken, Task> validate,
            CancellationToken cancellationToken) =>
            throw new NotSupportedException();
    }

    internal sealed class FakeJournalCharacterReadStore(SheetServiceTests.FakeResourceStore resources) : IJournalCharacterReadStore
    {
        public Task<IReadOnlyList<JournalCharacterAccess>> ReadAsync(
            int campaignId,
            IReadOnlyCollection<Guid> characterIds,
            int? userId,
            CancellationToken cancellationToken)
        {
            var ids = characterIds.ToHashSet();
            var result = resources.Characters
                .Where(character => character.CampaignId == campaignId && ids.Contains(character.Id))
                .Select(character =>
                {
                    var assignment = userId is int id
                        ? resources.Assignments.SingleOrDefault(x =>
                            x.CampaignId == campaignId && x.CharacterId == character.Id && x.UserId == id)
                        : null;
                    return new JournalCharacterAccess(character.Id, character.Name, assignment?.CanWrite);
                })
                .ToArray();
            return Task.FromResult<IReadOnlyList<JournalCharacterAccess>>(result);
        }
    }

    internal sealed class FakeJournalDataStore : IJournalDataStore
    {
        private readonly Dictionary<(int CampaignId, Guid RecordId), string> descriptions = [];

        public Task<string?> GetDescriptionAsync(int campaignId, Guid recordId, CancellationToken cancellationToken) =>
            Task.FromResult(descriptions.GetValueOrDefault((campaignId, recordId)));

        public Task SetDescriptionAsync(int campaignId, Guid recordId, string description, CancellationToken cancellationToken)
        {
            descriptions[(campaignId, recordId)] = description;
            return Task.CompletedTask;
        }

        public Task DeleteAsync(int campaignId, Guid recordId, CancellationToken cancellationToken)
        {
            descriptions.Remove((campaignId, recordId));
            return Task.CompletedTask;
        }
    }
}
