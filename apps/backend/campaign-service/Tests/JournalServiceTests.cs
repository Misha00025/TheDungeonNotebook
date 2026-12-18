using System.Text.Json;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Journal;
using Tdn.Campaigns.Sheets;

namespace CampaignService.Tests;

public sealed class JournalServiceTests
{
    [Fact]
    public void ClearSharedStatus()
    {
        var status = new JournalStatus { Id = Guid.NewGuid(), CampaignId = 7, Name = "Awaiting reward" };
        var quest = new JournalRecord
        {
            Id = Guid.NewGuid(), CampaignId = 7, Kind = JournalKind.Quest, Title = "Deliver letter",
            Description = "", StatusId = status.Id, Status = status
        };
        var promise = new JournalRecord
        {
            Id = Guid.NewGuid(), CampaignId = 7, Kind = JournalKind.Promise, Title = "Repay debt",
            Description = "", Closed = true, StatusId = status.Id, Status = status
        };

        foreach (var record in new[] { quest, promise })
            record.ClearStatus();

        Assert.Null(quest.StatusId);
        Assert.Null(promise.StatusId);
        Assert.Equal(2, quest.Revision);
        Assert.Equal(2, promise.Revision);
        Assert.False(quest.Closed);
        Assert.True(promise.Closed);
    }

    [Fact]
    public async Task PreserveLinkedParticipant()
    {
        var fixture = SheetServiceTests.CreateFixture();
        fixture.Campaigns.SeedMember(7, 201, false);
        fixture.Resources.SeedMember(7, 201);
        var iva = await SheetServiceTests.CreateCharacter(fixture, new CharacterCreateRequest { RequestId = Guid.NewGuid(), Name = "Iva" });
        var ren = await SheetServiceTests.CreateCharacter(fixture, new CharacterCreateRequest { RequestId = Guid.NewGuid(), Name = "Ren" });
        var ivaCharacter = fixture.Resources.Characters.Single(x => x.Id == iva.Id);
        var renCharacter = fixture.Resources.Characters.Single(x => x.Id == ren.Id);
        await fixture.Sheets.UpsertAssignmentAsync(new Subject(SubjectType.Admin, 1), 7, iva.Id, 200,
            new AssignmentRequest { CanWrite = true, ExpectedRevision = 0 }, default);
        await fixture.Sheets.UpsertAssignmentAsync(new Subject(SubjectType.Admin, 1), 7, ren.Id, 201,
            new AssignmentRequest { CanWrite = true, ExpectedRevision = 0 }, default);

        var store = new FakeJournalStore([ivaCharacter, renCharacter]);
        var journal = new JournalService(new global::Tdn.Campaigns.Campaigns.CampaignService(fixture.Campaigns), fixture.Sheets, store);
        var gm = new Subject(SubjectType.User, 100);
        var ivaPlayer = new Subject(SubjectType.User, 200);
        var renPlayer = new Subject(SubjectType.User, 201);
        var created = await journal.CreateAsync(ivaPlayer, 7, iva.Id, new StrictJournalCreateRequest(
            JournalKind.Quest,
            "Deliver a letter",
            "Take it to the harbour master.",
            new JournalPartiesInput(
                [new JournalParticipantInput(iva.Id, null)],
                [new JournalParticipantInput(null, "Ren")])), default);

        await journal.PatchAsync(gm, 7, created.Id, null, new StrictJournalPatchRequest(
            created.Revision,
            default,
            default,
            Json(JsonSerializer.Serialize(new[]
            {
                new
                {
                    op = "replace",
                    side = "second",
                    index = 0,
                    participant = new { characterId = ren.Id }
                }
            })),
            default), default);

        var ivaView = await journal.GetAsync(ivaPlayer, 7, created.Id, iva.Id, default);
        var hiddenRen = Assert.Single(ivaView.Parties.Second);
        Assert.Equal("Ren", hiddenRen.Name);
        Assert.Null(hiddenRen.CharacterId);

        await journal.PatchAsync(ivaPlayer, 7, created.Id, iva.Id, new StrictJournalPatchRequest(
            ivaView.Revision,
            default,
            Json("\"Meet at dawn.\""),
            default,
            default), default);

        var renView = await journal.GetAsync(renPlayer, 7, created.Id, ren.Id, default);
        Assert.Equal("Meet at dawn.", renView.Description);
        Assert.Equal(ren.Id, Assert.Single(renView.Parties.Second).CharacterId);
    }

    private static JsonElement Json(string value)
    {
        using var document = JsonDocument.Parse(value);
        return document.RootElement.Clone();
    }

    private sealed class FakeJournalStore(IReadOnlyCollection<CharacterMetadata> characters) : IJournalStore
    {
        private readonly Dictionary<Guid, CharacterMetadata> _characters = characters.ToDictionary(x => x.Id);
        private readonly Dictionary<Guid, JournalRecord> _records = [];

        public Task<IReadOnlyList<JournalRecord>> ListAsync(int campaignId, Guid? characterId, JournalKind? kind, bool? closed, CancellationToken ct) =>
            throw new NotSupportedException();

        public Task<JournalRecord?> GetAsync(int campaignId, Guid id, Guid? characterId, CancellationToken ct)
        {
            if (!_records.TryGetValue(id, out var record) || record.CampaignId != campaignId ||
                characterId is { } scoped && !record.Participants.Any(x => x.CharacterId == scoped))
                return Task.FromResult<JournalRecord?>(null);
            return Task.FromResult<JournalRecord?>(record);
        }

        public Task<JournalRecord> CreateAsync(JournalRecord record, CancellationToken ct)
        {
            PopulateCharacterNames(record);
            _records.Add(record.Id, record);
            return Task.FromResult(record);
        }

        public async Task<JournalWriteResult> UpdateAsync(int campaignId, Guid id, Guid? characterId, IReadOnlyCollection<Guid> targetCharacterIds, long expectedRevision, Func<JournalRecord, Task> validate, Action<JournalRecord> change, CancellationToken ct)
        {
            if (await GetAsync(campaignId, id, characterId, ct) is not { } record) return JournalWriteResult.NotFound;
            if (record.Revision != expectedRevision) return JournalWriteResult.Conflict;
            await validate(record);
            change(record);
            PopulateCharacterNames(record);
            record.Revision++;
            return characterId is { } scoped && !record.Participants.Any(x => x.CharacterId == scoped)
                ? JournalWriteResult.ScopeLost
                : JournalWriteResult.Updated;
        }

        public Task<JournalWriteResult> DeleteAsync(int campaignId, Guid id, Guid? characterId, long expectedRevision, CancellationToken ct) =>
            throw new NotSupportedException();

        private void PopulateCharacterNames(JournalRecord record)
        {
            foreach (var participant in record.Participants)
                participant.Character = participant.CharacterId is { } id ? _characters.GetValueOrDefault(id) : null;
        }
    }
}
