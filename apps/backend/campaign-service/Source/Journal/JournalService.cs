using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Calendar;
using Tdn.Campaigns.Persistence;
using Microsoft.EntityFrameworkCore.Storage;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Tdn.Campaigns.Journal;

public sealed class JournalService(CampaignService campaigns, SheetService sheets, IJournalStore store, IJournalStatusStore? statusStore = null, IJournalStatusAssignmentStore? statusAssignmentStore = null, ICalendarStore? calendarStore = null, CampaignCalendarTransaction? calendarTransaction = null, IJournalDeadlineStore? deadlineStore = null)
{
    private static readonly JsonSerializerOptions RequestJson = new(JsonSerializerDefaults.Web)
    {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) }
    };
    public async Task<IReadOnlyList<JournalSummaryDto>> ListAsync(Subject? subject, int campaignId, Guid? characterId, JournalKind? kind, bool? closed, CancellationToken ct)
    {
        var (access, canWrite) = await ResolveScope(subject, campaignId, characterId, false, ct);
        var records = await store.ListAsync(campaignId, characterId, kind, closed, ct);
        var summaries = new List<JournalSummaryDto>(records.Count);
        foreach (var record in records)
            summaries.Add(await Summary(record, access, canWrite, characterId, subject, campaignId, ct));
        return summaries;
    }

    public async Task<JournalRecordDto> GetAsync(Subject? subject, int campaignId, Guid id, Guid? characterId, CancellationToken ct)
    {
        var (access, canWrite) = await ResolveScope(subject, campaignId, characterId, false, ct);
        var record = await store.GetAsync(campaignId, id, characterId, ct) ?? throw NotFound();
        return await Detail(record, access, canWrite, characterId, subject, campaignId, ct);
    }

    public async Task<JournalRecordDto> CreateAsync(Subject? subject, int campaignId, Guid? characterId, StrictJournalCreateRequest request, CancellationToken ct)
    {
        var (access, canWrite) = await ResolveScope(subject, campaignId, characterId, true, ct);
        if (string.IsNullOrWhiteSpace(request.Title) || request.Description is null || !Enum.IsDefined(request.Kind) || request.Parties is null)
            throw BadRequest("invalid_record", "kind, a non-blank title, description and parties are required.");
        var parties = ValidateParties(request.Parties);
        if (characterId is { } scoped && !parties.Any(x => x.Participant.CharacterId == scoped))
            throw BadRequest("character_participation_required", "The selected character must participate.");
        await ValidateLinks(subject, campaignId, access, parties.Select(x => x.Participant).ToArray(), ct);
        var recordId = Guid.NewGuid();
        var record = new JournalRecord { Id = recordId, CampaignId = campaignId, AuthorType = (int)access.Subject.Type, AuthorId = access.Subject.Id, Kind = request.Kind, Title = request.Title, Description = request.Description, Participants = Arrange(parties, campaignId, recordId) };
        var deadline = ReadDeadline(request.Deadline);
        try
        {
            if (deadline?.Date is { } date)
            {
                var (tx, revision) = await CalendarTransaction.BeginAsync(campaignId, ct);
                await using (tx)
                {
                    if (revision is null) throw NotFound();
                    await ValidateDeadlineAsync(campaignId, deadline.CalendarRevision, date, ct);
                    record.SetLiveDeadline(date);
                    await store.CreateAsync(record, ct);
                    await CampaignCalendarTransaction.CommitAsync(tx, ct);
                }
            }
            else
                await store.CreateAsync(record, ct);
        }
        catch (JournalInvalidCharacterException) { throw BadRequest("invalid_character_reference", "A linked character is unavailable."); }
        return await Detail(record, access, true, characterId, subject, campaignId, ct);
    }

    public async Task<JournalWriteResult> PatchAsync(Subject? subject, int campaignId, Guid id, Guid? characterId, StrictJournalPatchRequest request, CancellationToken ct)
    {
        var (access, canWriteCharacter) = await ResolveScope(subject, campaignId, characterId, false, ct);
        var hasTitle = request.Title.ValueKind != System.Text.Json.JsonValueKind.Undefined;
        var hasDescription = request.Description.ValueKind != System.Text.Json.JsonValueKind.Undefined;
        var hasClosed = request.Closed.ValueKind != JsonValueKind.Undefined;
        var hasChanges = request.ParticipantChanges.ValueKind != JsonValueKind.Undefined;
        var hasStatus = request.StatusId.ValueKind != JsonValueKind.Undefined;
        var hasDeadline = request.Deadline.ValueKind != JsonValueKind.Undefined;
        if (request.ExpectedRevision < 1 || (!hasTitle && !hasDescription && !hasClosed && !hasChanges && !hasStatus && !hasDeadline))
            throw BadRequest("invalid_record", "A patch requires a positive expectedRevision and at least one change.");
        if (hasTitle && (request.Title.ValueKind != System.Text.Json.JsonValueKind.String || string.IsNullOrWhiteSpace(request.Title.GetString())))
            throw BadRequest("invalid_record", "title must be a non-blank string.");
        if (hasDescription && request.Description.ValueKind != System.Text.Json.JsonValueKind.String)
            throw BadRequest("invalid_record", "description must be a string.");
        if (hasClosed && request.Closed.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
            throw BadRequest("invalid_record", "closed must be a boolean.");
        Guid? statusId = null;
        if (hasStatus && request.StatusId.ValueKind != JsonValueKind.Null)
        {
            if (request.StatusId.ValueKind != JsonValueKind.String || !request.StatusId.TryGetGuid(out var parsed) || parsed == Guid.Empty)
                throw BadRequest("invalid_status", "statusId must be a non-empty ID or null.");
            statusId = parsed;
        }
        var deadline = hasDeadline ? ReadDeadline(request.Deadline) : null;
        if (hasChanges && request.ParticipantChanges.ValueKind != JsonValueKind.Array)
            throw BadRequest("invalid_parties", "participantChanges must be an array.");
        JournalParticipantChange[]? changes = null;
        if (hasChanges)
        {
            try { changes = request.ParticipantChanges.Deserialize<JournalParticipantChange[]>(RequestJson); }
            catch (JsonException) { throw BadRequest("invalid_parties", "participantChanges contains an invalid entry."); }
            if (changes is null || changes.Length == 0) throw BadRequest("invalid_parties", "participantChanges must not be empty.");
        }
        var current = await store.GetAsync(campaignId, id, characterId, ct) ?? throw NotFound();
        EnsureCanManage(current, access, canWriteCharacter);
        var targetIds = changes?.Where(x => x.Participant?.CharacterId is not null).Select(x => x.Participant!.CharacterId!.Value).Distinct().ToArray() ?? [];
        async Task Validate(JournalRecord record)
        {
            EnsureCanManage(record, access, canWriteCharacter);
            ApplyChanges(record, changes);
            await ValidateLinks(subject, campaignId, access,
                changes?.Where(x => x.Participant?.CharacterId is not null).Select(x => x.Participant!).ToArray() ?? [], ct);
        }
        void Change(JournalRecord record)
        {
            if (hasTitle) record.Title = request.Title.GetString()!;
            if (hasDescription) record.Description = request.Description.GetString()!;
            if (hasClosed) record.Closed = request.Closed.GetBoolean();
            if (changes is not null) record.Participants = Arrange(ApplyChanges(record, changes), campaignId, id);
        }
        JournalWriteResult result;
        IDbContextTransaction? coordinatedTransaction = null;
        try
        {
            if (hasDeadline)
            {
                var (tx, revision) = await CalendarTransaction.BeginAsync(campaignId, ct);
                coordinatedTransaction = tx;
                if (revision is null) throw NotFound();
            }
            async Task ValidateAll(JournalRecord record)
            {
                await Validate(record);
                if (hasDeadline)
                {
                    if (deadline?.Date is { } date)
                        await ValidateDeadlineAsync(campaignId, deadline.CalendarRevision, date, ct);
                    else if (record.HistoricalDeadline is not null)
                        throw BadRequest("invalid_deadline", "A historical deadline cannot be cleared.");
                }
            }
            void ChangeAll(JournalRecord record)
            {
                Change(record);
                if (hasDeadline)
                {
                    if (deadline?.Date is { } date) record.SetLiveDeadline(date);
                    else record.ClearLiveDeadline();
                }
            }
            result = hasStatus
                ? await StatusAssignmentStore.UpdateWithStatusAsync(campaignId, id, characterId, targetIds, statusId, request.ExpectedRevision, ValidateAll, ChangeAll, ct)
                : await store.UpdateAsync(campaignId, id, characterId, targetIds, request.ExpectedRevision, ValidateAll, ChangeAll, ct);
            if (coordinatedTransaction is not null && (result == JournalWriteResult.Updated || result == JournalWriteResult.ScopeLost))
                await CampaignCalendarTransaction.CommitAsync(coordinatedTransaction, ct);
        }
        catch (JournalInvalidCharacterException) { throw BadRequest("invalid_character_reference", "A linked character is unavailable."); }
        catch (JournalInvalidStatusException) { throw BadRequest("invalid_status", "The status is unavailable."); }
        finally
        {
            if (coordinatedTransaction is not null)
                await coordinatedTransaction.DisposeAsync();
        }
        if (result == JournalWriteResult.Updated)
            return result;
        if (result == JournalWriteResult.ScopeLost)
            return result;
        ThrowWriteResult(result);
        return result;
    }

    public async Task DeleteAsync(Subject? subject, int campaignId, Guid id, Guid? characterId, long expectedRevision, CancellationToken ct)
    {
        if (expectedRevision < 1) throw BadRequest("invalid_record", "expectedRevision must be positive.");
        var (access, canWrite) = await ResolveScope(subject, campaignId, characterId, false, ct);
        var record = await store.GetAsync(campaignId, id, characterId, ct) ?? throw NotFound();
        EnsureCanManage(record, access, canWrite);
        var result = await store.DeleteAsync(campaignId, id, characterId, expectedRevision, ct);
        ThrowWriteResult(result);
    }

    public async Task<IReadOnlyList<JournalStatusDto>> ListStatusesAsync(Subject? subject, int campaignId, CancellationToken ct)
    {
        await campaigns.GetAccessAsync(subject, campaignId, ct);
        return (await StatusStore.ListStatusesAsync(campaignId, ct)).Select(ToDto).ToArray();
    }

    public async Task<JournalStatusDto> GetStatusAsync(Subject? subject, int campaignId, Guid statusId, CancellationToken ct)
    {
        await campaigns.GetAccessAsync(subject, campaignId, ct);
        return ToDto(await StatusStore.GetStatusAsync(campaignId, statusId, ct) ?? throw StatusNotFound());
    }

    public async Task<JournalStatusDto> CreateStatusAsync(Subject? subject, int campaignId, StrictJournalStatusCreateRequest request, CancellationToken ct)
    {
        await RequireStatusAdmin(subject, campaignId, ct);
        if (string.IsNullOrWhiteSpace(request.Name)) throw BadRequest("invalid_status", "A non-blank status name is required.");
        return ToDto(await StatusStore.CreateStatusAsync(
            new JournalStatus { Id = Guid.NewGuid(), CampaignId = campaignId, Name = request.Name }, ct));
    }

    public async Task<JournalStatusDto> UpdateStatusAsync(Subject? subject, int campaignId, Guid statusId, StrictJournalStatusUpdateRequest request, CancellationToken ct)
    {
        await RequireStatusAdmin(subject, campaignId, ct);
        if (request.ExpectedRevision < 1 || string.IsNullOrWhiteSpace(request.Name))
            throw BadRequest("invalid_status", "A positive expectedRevision and non-blank name are required.");
        if (!await StatusStore.UpdateStatusAsync(campaignId, statusId, request.Name, request.ExpectedRevision, ct))
        {
            if (await StatusStore.GetStatusAsync(campaignId, statusId, ct) is null) throw StatusNotFound();
            throw RevisionConflict(statusId);
        }
        return ToDto(await StatusStore.GetStatusAsync(campaignId, statusId, ct) ?? throw StatusNotFound());
    }

    public async Task DeleteStatusAsync(Subject? subject, int campaignId, Guid statusId, long expectedRevision, CancellationToken ct)
    {
        await RequireStatusAdmin(subject, campaignId, ct);
        if (expectedRevision < 1) throw BadRequest("invalid_status", "expectedRevision must be positive.");
        var result = await StatusStore.DeleteStatusAsync(campaignId, statusId, expectedRevision, ct);
        if (result == JournalStatusWriteResult.NotFound) throw StatusNotFound();
        if (result == JournalStatusWriteResult.Conflict) throw RevisionConflict(statusId);
    }

    private IJournalStatusStore StatusStore => statusStore ?? throw new InvalidOperationException("The journal status store is not registered.");
    private IJournalStatusAssignmentStore StatusAssignmentStore => statusAssignmentStore ?? throw new InvalidOperationException("The journal status assignment store is not registered.");
    private IJournalDeadlineStore DeadlineStore => deadlineStore ?? throw new InvalidOperationException("The journal deadline store is not registered.");
    private CampaignCalendarTransaction CalendarTransaction => calendarTransaction ?? throw new InvalidOperationException("The campaign calendar transaction is not registered.");
    private ICalendarStore CalendarStore => calendarStore ?? throw new InvalidOperationException("The calendar store is not registered.");

    public async Task<JournalDueDto> ListDueAsync(Subject? subject, int campaignId, Guid? characterId, int year, int month, long calendarRevision, CancellationToken ct)
    {
        await ResolveScope(subject, campaignId, characterId, false, ct);
        if (year < 1 || month < 1 || calendarRevision < 1 || calendarRevision > 9007199254740991)
            throw BadRequest("invalid_calendar_month", "A valid year, month and calendarRevision are required.");
        var (entity, entries) = await DeadlineStore.ListDueAsync(campaignId, characterId, year, month, ct);
        if (entity is null) throw new DomainException(404, "calendar_not_found", "The campaign has no configured calendar.");
        if (entity.Revision != calendarRevision)
            throw new DomainException(409, "calendar_revision_conflict", "The calendar revision no longer matches.");
        var rules = JsonSerializer.Deserialize<CalendarRules>(entity.RulesJson, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        try { CalendarMath.DayCount(rules, year, month); }
        catch (DomainException ex) when (ex.Code == "invalid_calendar_month")
        {
            throw BadRequest("invalid_calendar_month", "The requested month is absent in that year.");
        }
        return new(entity.Revision, year, month, entries);
    }

    private async Task ValidateDeadlineAsync(int campaignId, long expectedCalendarRevision, CalendarDate date, CancellationToken ct)
    {
        if (expectedCalendarRevision < 1 || expectedCalendarRevision > 9007199254740991)
            throw BadRequest("invalid_deadline", "calendarRevision must be a positive safe integer.");
        var calendar = await CalendarStore.GetAsync(campaignId, ct)
            ?? throw new DomainException(404, "calendar_not_found", "The campaign has no configured calendar.");
        if (calendar.Revision != expectedCalendarRevision)
            throw new DomainException(409, "calendar_revision_conflict", "The calendar revision no longer matches.");
        var rules = JsonSerializer.Deserialize<CalendarRules>(calendar.RulesJson, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        try { CalendarMath.ValidateDate(rules, date); }
        catch (DomainException ex) when (ex.Code == "invalid_calendar_date")
        {
            throw BadRequest("invalid_deadline", "The deadline date does not exist in the current calendar.");
        }
    }

    private static StrictJournalDeadline? ReadDeadline(JsonElement value)
    {
        if (value.ValueKind is JsonValueKind.Undefined or JsonValueKind.Null)
            return null;
        if (value.ValueKind != JsonValueKind.Object)
            throw BadRequest("invalid_deadline", "deadline must be a live date or null.");
        try
        {
            var deadline = value.Deserialize<StrictJournalDeadline>(RequestJson);
            if (deadline?.Date is null) throw new JsonException();
            return deadline;
        }
        catch (JsonException)
        {
            throw BadRequest("invalid_deadline", "deadline must contain calendarRevision and date.");
        }
    }

    private async Task RequireStatusAdmin(Subject? subject, int campaignId, CancellationToken ct)
    {
        if (!(await campaigns.GetAccessAsync(subject, campaignId, ct)).IsAdmin)
            throw new DomainException(403, "journal_write_denied", "The operation is not permitted.");
    }

    private async Task<(CampaignAccess Access, bool CanWrite)> ResolveScope(Subject? subject, int campaignId, Guid? characterId, bool write, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        if (characterId is null)
        {
            if (!access.IsAdmin) throw new DomainException(403, "character_context_required", "A character context is required.");
            return (access, true);
        }
        await sheets.EnsureCharacterAccessAsync(subject, campaignId, characterId.Value, write, ct);
        return (access, await sheetsCanWrite(subject, campaignId, characterId.Value, ct));
    }

    private async Task<bool> sheetsCanWrite(Subject? subject, int campaignId, Guid characterId, CancellationToken ct)
    {
        try { await sheets.EnsureCharacterAccessAsync(subject, campaignId, characterId, true, ct); return true; }
        catch (DomainException e) when (e.StatusCode == 403) { return false; }
    }

    private static void EnsureCanManage(JournalRecord record, CampaignAccess access, bool canWriteCharacter)
    {
        if (!access.IsAdmin && (!canWriteCharacter || record.AuthorType != (int)access.Subject.Type || record.AuthorId != access.Subject.Id))
            throw new DomainException(403, "journal_write_denied", "The record cannot be managed in this context.");
    }

    private async Task ValidateLinks(Subject? subject, int campaignId, CampaignAccess access, JournalParticipantInput[] participants, CancellationToken ct)
    {
        foreach (var id in participants.Where(x => x.CharacterId is not null).Select(x => x.CharacterId!.Value).Distinct())
        {
            try { await sheets.EnsureCharacterAccessAsync(subject, campaignId, id, false, ct); }
            catch (DomainException) { throw BadRequest("invalid_character_reference", "A linked character is unavailable."); }
        }
    }

    private static JournalPartyEntry[] ValidateParties(JournalPartiesInput parties)
    {
        if (parties.First is null || parties.Second is null || parties.First.Length == 0 || parties.Second.Length == 0)
            throw BadRequest("invalid_parties", "Both parties must be nonempty.");
        foreach (var item in parties.First.Concat(parties.Second))
            if (item is null || (item.CharacterId is null) == string.IsNullOrWhiteSpace(item.Name))
                throw BadRequest("invalid_parties", "Each participant must be exactly one character link or non-blank name.");
        return parties.First.Select(x => new JournalPartyEntry(JournalSide.First, ValidateOne(x)))
            .Concat(parties.Second.Select(x => new JournalPartyEntry(JournalSide.Second, ValidateOne(x)))).ToArray();
    }

    private static JournalPartyEntry[] ApplyChanges(JournalRecord record, JournalParticipantChange[]? changes)
    {
        if (changes is null) return record.Participants.OrderBy(x => x.Side).ThenBy(x => x.Position).Select(x => new JournalPartyEntry(x.Side, new JournalParticipantInput(x.CharacterId, x.Name))).ToArray();
        if (changes.Length == 0) throw BadRequest("invalid_parties", "participantChanges must not be empty.");
        var original = Enum.GetValues<JournalSide>().ToDictionary(side => side, side => record.Participants.Where(x => x.Side == side).OrderBy(x => x.Position).Select(x => new JournalParticipantInput(x.CharacterId, x.Name)).ToArray());
        var replacements = new Dictionary<(JournalSide, int), JournalParticipantInput>();
        var removals = new HashSet<(JournalSide, int)>();
        var additions = Enum.GetValues<JournalSide>().ToDictionary(x => x, _ => new List<JournalParticipantInput>());
        foreach (var change in changes)
        {
            if (change is null || !Enum.IsDefined(change.Side)) throw BadRequest("invalid_parties", "Invalid participant change.");
            if (change.Op == "add" && change.Index is null && change.Participant is not null) additions[change.Side].Add(ValidateOne(change.Participant));
            else if (change.Op is "replace" or "remove" && change.Index is { } index && index >= 0 && index < original[change.Side].Length)
            {
                var key = (change.Side, index);
                if (replacements.ContainsKey(key) || removals.Contains(key)) throw BadRequest("invalid_parties", "A participant position may be targeted once.");
                if (change.Op == "replace" && change.Participant is not null) replacements[key] = ValidateOne(change.Participant);
                else if (change.Op == "remove" && change.Participant is null) removals.Add(key);
                else throw BadRequest("invalid_parties", "Invalid participant change.");
            }
            else throw BadRequest("invalid_parties", "Invalid participant change.");
        }
        var result = new List<JournalPartyEntry>();
        foreach (var side in Enum.GetValues<JournalSide>())
        {
            var next = original[side].Select((item, index) => (side, index, item))
                .Where(x => !removals.Contains((side, x.index)))
                .Select(x => replacements.GetValueOrDefault((side, x.index), x.item)).Concat(additions[side]).ToArray();
            if (next.Length == 0) throw BadRequest("invalid_parties", "Both resulting parties must be nonempty.");
            result.AddRange(next.Select(x => new JournalPartyEntry(side, x)));
        }
        return result.ToArray();
    }

    private static JournalParticipantInput ValidateOne(JournalParticipantInput? input)
    {
        if (input is null || (input.CharacterId is null) == string.IsNullOrWhiteSpace(input.Name)) throw BadRequest("invalid_parties", "A participant must be exactly one character link or name.");
        return input;
    }
    private static List<JournalParticipant> Arrange(JournalPartyEntry[] list, int campaignId, Guid recordId)
    {
        return list.GroupBy(x => x.Side).SelectMany(group => group.Select((x, i) => new JournalParticipant { CampaignId = campaignId, RecordId = recordId, Side = x.Side, Position = i, CharacterId = x.Participant.CharacterId, Name = x.Participant.Name })).ToList();
    }
    private async Task<JournalSummaryDto> Summary(JournalRecord r, CampaignAccess access, bool canWrite, Guid? scope, Subject? subject, int campaignId, CancellationToken ct) =>
        new(r.Id, r.Revision, r.Kind, r.Title, await Project(r, access, subject, campaignId, ct), r.Closed, ToStatus(r.Status), await ProjectDeadline(r, campaignId, ct), access.IsAdmin || (canWrite && r.AuthorType == (int)access.Subject.Type && r.AuthorId == access.Subject.Id));
    private async Task<JournalRecordDto> Detail(JournalRecord r, CampaignAccess access, bool canWrite, Guid? scope, Subject? subject, int campaignId, CancellationToken ct) =>
        new(r.Id, r.Revision, r.Kind, r.Title, r.Description, await Project(r, access, subject, campaignId, ct), r.Closed, ToStatus(r.Status), await ProjectDeadline(r, campaignId, ct), access.IsAdmin || (canWrite && r.AuthorType == (int)access.Subject.Type && r.AuthorId == access.Subject.Id));

    private async Task<object?> ProjectDeadline(JournalRecord record, int campaignId, CancellationToken ct)
    {
        if (record.HistoricalDeadline is { } text)
            return new JournalHistoricalDeadlineDto(text);
        if (record.DeadlineYear is not { } year)
            return null;
        var entity = await CalendarStore.GetAsync(campaignId, ct);
        if (entity is null) return null;
        var rules = JsonSerializer.Deserialize<CalendarRules>(entity.RulesJson, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        var month = CalendarMath.PresentMonths(rules, year)[record.DeadlineMonth!.Value - 1].Rule.Name;
        return new JournalLiveDeadlineDto(new CalendarDate(year, record.DeadlineMonth.Value, record.DeadlineDay!.Value), month);
    }
    private async Task<JournalPartiesDto> Project(JournalRecord r, CampaignAccess access, Subject? subject, int campaignId, CancellationToken ct)
    {
        async Task<JournalParticipantDto[]> Side(JournalSide side)
        {
            var result = new List<JournalParticipantDto>();
            foreach (var item in r.Participants.Where(x => x.Side == side).OrderBy(x => x.Position))
            {
                if (item.CharacterId is not { } id) { result.Add(new(item.Name!)); continue; }
                try
                {
                    var character = await sheets.EnsureCharacterAccessAsync(subject, campaignId, id, false, ct);
                    result.Add(new(character.Name, id));
                }
                catch (DomainException) { result.Add(new(item.Character?.Name ?? item.Name ?? "", null)); }
            }
            return result.ToArray();
        }
        return new(await Side(JournalSide.First), await Side(JournalSide.Second));
    }
    private static void ThrowWriteResult(JournalWriteResult result)
    {
        if (result == JournalWriteResult.Conflict) throw new DomainException(409, "revision_conflict", "The record revision no longer matches.");
        if (result is JournalWriteResult.NotFound or JournalWriteResult.ScopeLost) throw NotFound();
    }
    private static DomainException NotFound() => new(404, "record_not_found", "The requested record was not found.");
    private static DomainException StatusNotFound() => new(404, "status_not_found", "The requested status was not found.");
    private static DomainException RevisionConflict(Guid id) => new(409, "revision_conflict", "The status revision no longer matches.", id);
    private static DomainException BadRequest(string code, string detail) => new(400, code, detail);
    private static JournalStatusDto ToDto(JournalStatus status) => new(status.Id, status.Name, status.Revision);
    private static JournalStatusDto? ToStatus(JournalStatus? status) => status is null ? null : ToDto(status);
}
