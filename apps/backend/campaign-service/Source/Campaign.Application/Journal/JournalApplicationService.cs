using Tdn.Campaigns.Access;
using Tdn.Campaigns.Calendars;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Common;

namespace Tdn.Campaigns.Journal;

public sealed class JournalApplicationService(
    ICampaignAccess campaignAccess,
    IJournalStore store,
    IJournalCharacterReadStore characters,
    IJournalDataStore data,
    ICampaignCalendarStore calendars)
{
    public async Task<JournalCollectionResult> ListAsync(
        Subject? subject,
        int campaignId,
        JournalListQuery query,
        CancellationToken cancellationToken)
    {
        var access = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        var filter = ReadListFilter(campaignId, access, query);
        if (filter.CharacterId is Guid characterId)
        {
            var character = await ReadCharactersAsync(access, campaignId, [characterId], cancellationToken);
            if (!CanRead(access, characterId, character))
                throw NotFound();
        }

        var page = await store.ListAsync(filter, cancellationToken);
        var recordIds = page.Records.Select(record => record.Id).ToArray();
        IReadOnlyList<JournalParticipant> links = recordIds.Length == 0
            ? []
            : await store.GetParticipantsAsync(campaignId, recordIds, cancellationToken);
        var characterIds = links.Where(link => link.CharacterId is not null)
            .Select(link => link.CharacterId!.Value)
            .Distinct()
            .ToArray();
        var characterMap = await ReadCharactersAsync(access, campaignId, characterIds, cancellationToken);
        var linkMap = links.GroupBy(link => link.RecordId).ToDictionary(group => group.Key, group => (IReadOnlyList<JournalParticipant>)group.ToArray());
        var items = page.Records.Select(record =>
        {
            var recordLinks = linkMap.GetValueOrDefault(record.Id) ?? [];
            if (!IsVisible(access, recordLinks, characterMap))
                throw new InvalidOperationException("The journal store returned a record outside the authorized set.");
            return ProjectMetadata(record, recordLinks, access, characterMap);
        }).ToArray();
        return new JournalCollectionResult(items, page.Total);
    }

    public async Task<JournalFullRecord> GetAsync(
        Subject? subject,
        int campaignId,
        Guid recordId,
        CancellationToken cancellationToken)
    {
        var access = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        var record = await store.GetAsync(campaignId, recordId, cancellationToken) ?? throw NotFound();
        var links = await store.GetParticipantsAsync(campaignId, [recordId], cancellationToken);
        var characterIds = CharacterIds(links);
        var characterMap = await ReadCharactersAsync(access, campaignId, characterIds, cancellationToken);
        if (!IsVisible(access, links, characterMap))
            throw NotFound();
        var description = await data.GetDescriptionAsync(campaignId, recordId, cancellationToken) ?? string.Empty;
        return new JournalFullRecord(ProjectMetadata(record, links, access, characterMap), description);
    }

    public async Task<JournalFullRecord> CreateAsync(
        Subject? subject,
        int campaignId,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        var access = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        var input = ReadCreate(fields);
        var characterIds = input.Participants.Where(item => item.Participant.CharacterId is not null)
            .Select(item => item.Participant.CharacterId!.Value)
            .Distinct()
            .ToArray();
        var characterMap = await ReadCharactersAsync(access, campaignId, characterIds, cancellationToken);
        ValidateNewCharacterReferences(access, characterIds, characterMap);
        if (!access.IsAdmin &&
            !characterIds.Any(id => ResolveCharacterAccess(access, id, characterMap).CanWrite))
            throw Invalid("character_participation_required", "A member must link at least one writable character.");
        if (input.Deadline is not null)
            await ValidateDeadlineAsync(campaignId, input.Deadline, cancellationToken);

        var recordId = Guid.NewGuid();
        var record = Domain(() => JournalRecord.Create(
            recordId,
            campaignId,
            (int)access.Subject.Type,
            access.Subject.Id,
            input.Kind,
            input.Title,
            closed: input.Closed,
            deadline: input.Deadline));
        var links = BuildParticipants(campaignId, recordId, input.Participants);
        var created = await store.CreateAsync(record, links, cancellationToken);
        return new JournalFullRecord(ProjectMetadata(created.Record, created.Participants, access, characterMap), string.Empty);
    }

    public async Task<JournalMetadata> PutAsync(
        Subject? subject,
        int campaignId,
        Guid recordId,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        var input = ReadPut(fields);
        var updated = await store.UpdateMetadataAsync(
            campaignId,
            recordId,
            async (record, links, ct) =>
            {
                var currentAccess = await campaignAccess.GetAccessAsync(subject, campaignId, ct);
                var characterMap = await ReadCharactersAsync(currentAccess, campaignId, CharacterIds(links), ct);
                RequireManage(currentAccess, record, links, characterMap);
                if (input.Deadline is not null && input.Deadline != record.GetLiveDeadline())
                    await ValidateDeadlineAsync(campaignId, input.Deadline, ct);
                Domain(() =>
                {
                    record.SetTitle(input.Title);
                    record.SetClosed(input.Closed);
                    if (input.Deadline is not null)
                        record.SetLiveDeadline(input.Deadline);
                    else
                        record.ClearDeadline();
                });
            },
            cancellationToken);
        if (updated is null)
            throw NotFound();
        var finalAccess = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        return await ProjectMetadataAsync(updated.Record, updated.Participants, finalAccess, cancellationToken);
    }

    public async Task<JournalMetadata> PatchAsync(
        Subject? subject,
        int campaignId,
        Guid recordId,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        var input = ReadPatch(fields);
        var updated = await store.UpdateMetadataAsync(
            campaignId,
            recordId,
            async (record, links, ct) =>
            {
                var currentAccess = await campaignAccess.GetAccessAsync(subject, campaignId, ct);
                var characterMap = await ReadCharactersAsync(currentAccess, campaignId, CharacterIds(links), ct);
                RequireManage(currentAccess, record, links, characterMap);
                GameDate? deadline = null;
                var updateDeadline = input.Deadline is not null;
                if (input.Deadline is { } deadlinePatch)
                {
                    if (deadlinePatch.IsNull)
                    {
                        Domain(record.ClearDeadline);
                    }
                    else
                    {
                        var currentDeadline = record.GetLiveDeadline();
                        deadline = ReadMergedDeadline(deadlinePatch.Fields!, currentDeadline);
                        if (record.HistoricalDeadline is not null || deadline != currentDeadline)
                            await ValidateDeadlineAsync(campaignId, deadline, ct);
                        Domain(() => record.SetLiveDeadline(deadline));
                    }
                }
                if (input.Title is not null)
                    Domain(() => record.SetTitle(input.Title));
                if (input.Closed is bool closed)
                    record.SetClosed(closed);
                if (updateDeadline && input.Deadline!.IsNull)
                    Domain(record.ClearDeadline);
            },
            cancellationToken);
        if (updated is null)
            throw NotFound();
        var finalAccess = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        return await ProjectMetadataAsync(updated.Record, updated.Participants, finalAccess, cancellationToken);
    }

    public async Task DeleteAsync(
        Subject? subject,
        int campaignId,
        Guid recordId,
        CancellationToken cancellationToken)
    {
        var deleted = await store.DeleteAsync(
            campaignId,
            recordId,
            async (record, links, ct) =>
            {
                var access = await campaignAccess.GetAccessAsync(subject, campaignId, ct);
                var characterMap = await ReadCharactersAsync(access, campaignId, CharacterIds(links), ct);
                RequireManage(access, record, links, characterMap);
            },
            cancellationToken);
        if (!deleted)
            throw NotFound();
        await data.DeleteAsync(campaignId, recordId, cancellationToken);
    }

    public async Task<JournalData> PutDataAsync(
        Subject? subject,
        int campaignId,
        Guid recordId,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        var description = ReadDescription(fields, required: true);
        await RequireManageExistingAsync(subject, campaignId, recordId, cancellationToken);
        await data.SetDescriptionAsync(campaignId, recordId, description!, cancellationToken);
        return new JournalData(description!);
    }

    public async Task<JournalData> PatchDataAsync(
        Subject? subject,
        int campaignId,
        Guid recordId,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        var description = ReadDescription(fields, required: false);
        await RequireManageExistingAsync(subject, campaignId, recordId, cancellationToken);
        if (description is null)
            return new JournalData(await data.GetDescriptionAsync(campaignId, recordId, cancellationToken) ?? string.Empty);
        await data.SetDescriptionAsync(campaignId, recordId, description, cancellationToken);
        return new JournalData(description);
    }

    public async Task<JournalParticipantReplacement> ReplaceSideAsync(
        Subject? subject,
        int campaignId,
        Guid recordId,
        string side,
        IReadOnlyList<WritableFieldValue> entries,
        CancellationToken cancellationToken)
    {
        var targetSide = side switch
        {
            "first" => JournalSide.First,
            "second" => JournalSide.Second,
            _ => throw Invalid("invalid_participants", "The participant side is invalid.")
        };
        var input = ReadSideParticipants(entries);
        var replacements = BuildParticipants(campaignId, recordId, targetSide, input);
        var updated = await store.ReplaceSideAsync(
            campaignId,
            recordId,
            targetSide,
            replacements,
            async (record, links, ct) =>
            {
                var access = await campaignAccess.GetAccessAsync(subject, campaignId, ct);
                var ids = CharacterIds(links).Concat(input.Where(item => item.CharacterId is not null)
                    .Select(item => item.CharacterId!.Value)).Distinct().ToArray();
                var characterMap = await ReadCharactersAsync(access, campaignId, ids, ct);
                RequireManage(access, record, links, characterMap);
                if (!access.IsAdmin && links.Where(link => link.Side == targetSide && link.CharacterId is not null)
                    .Any(link => !ResolveCharacterAccess(access, link.CharacterId!.Value, characterMap).CanRead))
                    throw Forbidden();
                ValidateNewCharacterReferences(
                    access,
                    input.Where(item => item.CharacterId is not null).Select(item => item.CharacterId!.Value).Distinct().ToArray(),
                    characterMap);
            },
            cancellationToken);
        if (updated is null)
            throw NotFound();
        var finalAccess = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        var finalMap = await ReadCharactersAsync(finalAccess, campaignId, CharacterIds(updated.Participants), cancellationToken);
        if (!IsVisible(finalAccess, updated.Participants, finalMap))
            return new JournalParticipantReplacement(null, ScopeLost: true);
        return new JournalParticipantReplacement(
            ProjectMetadata(updated.Record, updated.Participants, finalAccess, finalMap),
            ScopeLost: false);
    }

    private async Task RequireManageExistingAsync(
        Subject? subject,
        int campaignId,
        Guid recordId,
        CancellationToken cancellationToken)
    {
        var access = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        var record = await store.GetAsync(campaignId, recordId, cancellationToken) ?? throw NotFound();
        var links = await store.GetParticipantsAsync(campaignId, [recordId], cancellationToken);
        var characterMap = await ReadCharactersAsync(access, campaignId, CharacterIds(links), cancellationToken);
        RequireManage(access, record, links, characterMap);
    }

    private async Task<JournalMetadata> ProjectMetadataAsync(
        JournalRecord record,
        IReadOnlyList<JournalParticipant> links,
        CampaignAccess access,
        CancellationToken cancellationToken)
    {
        var characterMap = await ReadCharactersAsync(access, record.CampaignId, CharacterIds(links), cancellationToken);
        return ProjectMetadata(record, links, access, characterMap);
    }

    private async Task<IReadOnlyDictionary<Guid, JournalCharacterAccess>> ReadCharactersAsync(
        CampaignAccess access,
        int campaignId,
        IReadOnlyCollection<Guid> ids,
        CancellationToken cancellationToken)
    {
        if (ids.Count == 0)
            return new Dictionary<Guid, JournalCharacterAccess>();
        int? userId = access.Subject.Type == SubjectType.User ? access.Subject.Id : null;
        return (await characters.ReadAsync(campaignId, ids, userId, cancellationToken))
            .ToDictionary(character => character.Id);
    }

    private static JournalMetadata ProjectMetadata(
        JournalRecord record,
        IReadOnlyList<JournalParticipant> links,
        CampaignAccess access,
        IReadOnlyDictionary<Guid, JournalCharacterAccess> characterMap)
    {
        var projected = links.OrderBy(link => link.Side).ThenBy(link => link.Position).Select(link =>
        {
            if (link.CharacterId is not Guid characterId)
                return new JournalParticipantView(link.Name!, SideName(link.Side));
            if (!characterMap.TryGetValue(characterId, out var character))
                throw new InvalidOperationException("A journal participant references a missing campaign character.");
            var decision = CharacterAccessRules.Resolve(access.IsAdmin, true, character.AssignmentCanWrite);
            return decision.CanRead
                ? new JournalParticipantView(character.Name, SideName(link.Side), characterId)
                : new JournalParticipantView(character.Name, SideName(link.Side), Restricted: true);
        }).ToArray();
        var canManage = access.IsAdmin ||
                        (IsAuthor(record, access.Subject) &&
                         links.Where(link => link.CharacterId is not null)
                             .Any(link => ResolveCharacterAccess(access, link.CharacterId!.Value, characterMap).CanWrite));
        return new JournalMetadata(
            record.Id,
            KindName(record.Kind),
            record.Title,
            record.Closed,
            ToDateView(record.GetLiveDeadline()),
            record.HistoricalDeadline,
            projected,
            canManage);
    }

    private static bool IsVisible(
        CampaignAccess access,
        IReadOnlyList<JournalParticipant> links,
        IReadOnlyDictionary<Guid, JournalCharacterAccess> characterMap) =>
        access.IsAdmin ||
        links.Where(link => link.CharacterId is not null)
            .Any(link => ResolveCharacterAccess(access, link.CharacterId!.Value, characterMap).CanRead);

    private static void RequireManage(
        CampaignAccess access,
        JournalRecord record,
        IReadOnlyList<JournalParticipant> links,
        IReadOnlyDictionary<Guid, JournalCharacterAccess> characterMap)
    {
        if (!access.IsAdmin &&
            (!IsAuthor(record, access.Subject) ||
             !links.Where(link => link.CharacterId is not null)
                 .Any(link => ResolveCharacterAccess(access, link.CharacterId!.Value, characterMap).CanWrite)))
            throw Forbidden();
    }

    private static bool IsAuthor(JournalRecord record, Subject subject) =>
        record.AuthorType == (int)subject.Type && record.AuthorId == subject.Id;

    private static string KindName(JournalKind kind) => kind switch
    {
        JournalKind.Quest => "quest",
        JournalKind.Promise => "promise",
        _ => throw new InvalidOperationException("The journal record has an unsupported kind.")
    };

    private static string SideName(JournalSide side) => side switch
    {
        JournalSide.First => "first",
        JournalSide.Second => "second",
        _ => throw new InvalidOperationException("The journal participant has an unsupported side.")
    };

    private static JournalDateView? ToDateView(GameDate? date) =>
        date is null ? null : new JournalDateView(date.Year, date.Month, date.Day);

    private static CharacterAccessDecision ResolveCharacterAccess(
        CampaignAccess access,
        Guid characterId,
        IReadOnlyDictionary<Guid, JournalCharacterAccess> characterMap)
    {
        var exists = characterMap.TryGetValue(characterId, out var character);
        return CharacterAccessRules.Resolve(access.IsAdmin, exists, character?.AssignmentCanWrite);
    }

    private static bool CanRead(
        CampaignAccess access,
        Guid characterId,
        IReadOnlyDictionary<Guid, JournalCharacterAccess> characterMap) =>
        ResolveCharacterAccess(access, characterId, characterMap).CanRead;

    private static void ValidateNewCharacterReferences(
        CampaignAccess access,
        IReadOnlyCollection<Guid> ids,
        IReadOnlyDictionary<Guid, JournalCharacterAccess> characterMap)
    {
        foreach (var id in ids)
            if (!CanRead(access, id, characterMap))
                throw Invalid("invalid_character_reference", "A linked character is unavailable.");
    }

    private async Task ValidateDeadlineAsync(int campaignId, GameDate date, CancellationToken cancellationToken)
    {
        var calendar = await calendars.GetAsync(campaignId, cancellationToken)
            ?? throw Failure(
                ApplicationFailureCategory.Conflict,
                "calendar_not_configured",
                "The campaign has no configured calendar.");
        try
        {
            CalendarMath.ValidateDate(calendar.Rules, date);
        }
        catch (CalendarDomainException exception) when (exception.Code == "invalid_calendar_date")
        {
            throw Invalid("invalid_deadline", "The deadline date does not exist in the current calendar.");
        }
    }

    private static JournalListFilter ReadListFilter(int campaignId, CampaignAccess access, JournalListQuery query)
    {
        JournalKind? kind = query.Kind?.Trim().ToLowerInvariant() switch
        {
            null => null,
            "quest" => JournalKind.Quest,
            "promise" => JournalKind.Promise,
            _ => throw Invalid("invalid_kind", "kind must be 'quest' or 'promise'.")
        };
        var sort = query.Sort?.Trim().ToLowerInvariant() switch
        {
            null => JournalSort.Title,
            "title" => JournalSort.Title,
            "id" => JournalSort.Id,
            _ => throw Invalid("invalid_sort", "sort must be 'title' or 'id'.")
        };
        if ((query.Year is null) != (query.Month is null) || query.Year is < 1 || query.Month is < 1)
            throw Invalid("invalid_calendar_month", "year and month must be supplied together as positive integers.");
        var range = ListRange.Normalize(query.Offset, query.Limit, query.Order);
        return new JournalListFilter(
            campaignId,
            access.IsAdmin,
            access.Subject.Type == SubjectType.User ? access.Subject.Id : null,
            query.CharacterId,
            kind,
            query.Closed,
            query.Search,
            query.Year,
            query.Month,
            sort,
            range);
    }

    private static CreateInput ReadCreate(WritableFields fields)
    {
        CheckFields(fields.Values, "kind", "title", "closed", "participants", "deadline");
        if (!fields.Values.TryGetValue("kind", out var kindValue) ||
            kindValue.Kind != WritableFieldValueKind.String ||
            kindValue.StringValue is not ("quest" or "promise"))
            throw Invalid("invalid_record", "kind must be 'quest' or 'promise'.");
        if (!fields.Values.TryGetValue("title", out var titleValue))
            throw Invalid("invalid_record", "title is required.");
        var title = ReadTitle(titleValue);
        var closed = false;
        if (fields.Values.TryGetValue("closed", out var closedValue))
        {
            if (closedValue.Kind != WritableFieldValueKind.Boolean || closedValue.BooleanValue is not bool parsedClosed)
                throw Invalid("invalid_record", "closed must be a boolean.");
            closed = parsedClosed;
        }
        IReadOnlyList<ParticipantWithSide> participants = fields.Values.TryGetValue("participants", out var participantsValue)
            ? ReadParticipants(participantsValue, includeSide: true)
            : [];
        var deadline = fields.Values.TryGetValue("deadline", out var deadlineValue)
            ? ReadFullDeadline(deadlineValue)
            : null;
        return new CreateInput(
            kindValue.StringValue == "quest" ? JournalKind.Quest : JournalKind.Promise,
            title,
            closed,
            participants,
            deadline);
    }

    private static PutInput ReadPut(WritableFields fields)
    {
        CheckFields(fields.Values, "title", "closed", "deadline");
        if (!fields.Values.TryGetValue("title", out var titleValue) ||
            !fields.Values.TryGetValue("closed", out var closedValue) ||
            closedValue.Kind != WritableFieldValueKind.Boolean ||
            closedValue.BooleanValue is not bool closed)
            throw Invalid("invalid_record", "PUT requires a non-blank title and boolean closed.");
        return new PutInput(
            ReadTitle(titleValue),
            closed,
            fields.Values.TryGetValue("deadline", out var deadlineValue) ? ReadFullDeadline(deadlineValue) : null);
    }

    private static PatchInput ReadPatch(WritableFields fields)
    {
        CheckFields(fields.Values, "title", "closed", "deadline");
        var title = fields.Values.TryGetValue("title", out var titleValue) ? ReadTitle(titleValue) : null;
        bool? closed = null;
        if (fields.Values.TryGetValue("closed", out var closedValue))
        {
            if (closedValue.Kind != WritableFieldValueKind.Boolean || closedValue.BooleanValue is not bool result)
                throw Invalid("invalid_record", "closed must be a boolean.");
            closed = result;
        }
        DeadlinePatch? deadline = null;
        if (fields.Values.TryGetValue("deadline", out var deadlineValue))
        {
            if (deadlineValue.Kind == WritableFieldValueKind.Null)
                deadline = new DeadlinePatch(true, null);
            else
                deadline = new DeadlinePatch(false, RequireObject(deadlineValue, "invalid_deadline"));
        }
        return new PatchInput(title, closed, deadline);
    }

    private static IReadOnlyList<ParticipantWithSide> ReadParticipants(
        WritableFieldValue value,
        bool includeSide)
    {
        if (value.Kind != WritableFieldValueKind.Array || value.ArrayValue is null)
            throw Invalid("invalid_participants", "participants must be an array.");
        return value.ArrayValue.Select(item =>
        {
            var fields = RequireObject(item, "invalid_participants");
            if (!fields.TryGetValue("side", out var sideValue) ||
                sideValue.Kind != WritableFieldValueKind.String)
                throw Invalid("invalid_participants", "Each participant requires side 'first' or 'second'.");
            var side = sideValue.StringValue switch
            {
                "first" => JournalSide.First,
                "second" => JournalSide.Second,
                _ => throw Invalid("invalid_participants", "Each participant requires side 'first' or 'second'.")
            };
            return new ParticipantWithSide(side, ReadParticipant(item, includeSide));
        }).ToArray();
    }

    private static IReadOnlyList<JournalParticipantInput> ReadSideParticipants(
        IReadOnlyList<WritableFieldValue> entries) =>
        entries.Select(item => ReadParticipant(item, includeSide: false)).ToArray();

    private static JournalParticipantInput ReadParticipant(WritableFieldValue value, bool includeSide)
    {
        var fields = RequireObject(value, "invalid_participants");
        CheckFields(fields, includeSide
            ? new[] { "name", "characterId", "side" }
            : new[] { "name", "characterId" });
        var hasName = fields.TryGetValue("name", out var nameValue);
        var hasCharacterId = fields.TryGetValue("characterId", out var idValue);
        if (hasName == hasCharacterId)
            throw Invalid("invalid_participants", "Each participant must have exactly one of name or characterId.");
        if (hasName)
        {
            if (nameValue!.Kind != WritableFieldValueKind.String || string.IsNullOrWhiteSpace(nameValue.StringValue))
                throw Invalid("invalid_participants", "A participant name must be non-blank.");
        }
        Guid? characterId = null;
        if (hasCharacterId)
        {
            if (idValue!.Kind != WritableFieldValueKind.String ||
                !Guid.TryParse(idValue.StringValue, out var parsed) ||
                parsed == Guid.Empty)
                throw Invalid("invalid_participants", "characterId must be a non-empty UUID.");
            characterId = parsed;
        }
        if (includeSide && (!fields.TryGetValue("side", out var side) ||
            side.Kind != WritableFieldValueKind.String ||
            side.StringValue is not ("first" or "second")))
            throw Invalid("invalid_participants", "Each participant requires side 'first' or 'second'.");
        return new JournalParticipantInput(characterId, hasName ? nameValue!.StringValue : null);
    }

    private static IReadOnlyList<JournalParticipant> BuildParticipants(
        int campaignId,
        Guid recordId,
        IReadOnlyList<ParticipantWithSide> inputs)
    {
        var positions = new Dictionary<JournalSide, int>
        {
            [JournalSide.First] = 0,
            [JournalSide.Second] = 0
        };
        var result = new List<JournalParticipant>(inputs.Count);
        foreach (var item in inputs)
        {
            var side = item.Side;
            result.Add(Domain(() => JournalParticipant.Create(
                campaignId,
                recordId,
                side,
                positions[side]++,
                item.Participant.CharacterId,
                item.Participant.Name)));
        }
        return result;
    }

    private static IReadOnlyList<JournalParticipant> BuildParticipants(
        int campaignId,
        Guid recordId,
        JournalSide side,
        IReadOnlyList<JournalParticipantInput> inputs) =>
        inputs.Select((item, index) => Domain(() => JournalParticipant.Create(
            campaignId,
            recordId,
            side,
            index,
            item.CharacterId,
            item.Name))).ToArray();

    private static string? ReadDescription(WritableFields fields, bool required)
    {
        CheckFields(fields.Values, "description");
        if (!fields.Values.TryGetValue("description", out var value))
        {
            if (required)
                throw Invalid("invalid_journal_data", "description is required.");
            return null;
        }
        if (value.Kind != WritableFieldValueKind.String)
            throw Invalid("invalid_journal_data", "description must be a string.");
        return value.StringValue;
    }

    private static GameDate? ReadFullDeadline(WritableFieldValue value)
    {
        if (value.Kind == WritableFieldValueKind.Null)
            return null;
        return ReadDate(RequireObject(value, "invalid_deadline"), current: null);
    }

    private static GameDate ReadMergedDeadline(
        IReadOnlyDictionary<string, WritableFieldValue> fields,
        GameDate? current)
    {
        CheckFields(fields, "year", "month", "day");
        if (current is null &&
            (!fields.ContainsKey("year") || !fields.ContainsKey("month") || !fields.ContainsKey("day")))
            throw Invalid("invalid_deadline", "A new deadline requires year, month and day.");
        return ReadDate(fields, current);
    }

    private static GameDate ReadDate(
        IReadOnlyDictionary<string, WritableFieldValue> fields,
        GameDate? current)
    {
        CheckFields(fields, "year", "month", "day");
        var year = fields.TryGetValue("year", out var yearValue)
            ? ReadPositiveInt(yearValue)
            : current?.Year;
        var month = fields.TryGetValue("month", out var monthValue)
            ? ReadPositiveInt(monthValue)
            : current?.Month;
        var day = fields.TryGetValue("day", out var dayValue)
            ? ReadPositiveInt(dayValue)
            : current?.Day;
        if (year is null || month is null || day is null)
            throw Invalid("invalid_deadline", "A deadline requires year, month and day.");
        return new GameDate(year.Value, month.Value, day.Value);
    }

    private static int ReadPositiveInt(WritableFieldValue value)
    {
        if (value.Kind != WritableFieldValueKind.Integer || value.IntegerValue is not int number || number < 1)
            throw Invalid("invalid_deadline", "Deadline coordinates must be positive Int32 values.");
        return number;
    }

    private static string ReadTitle(WritableFieldValue value)
    {
        if (value.Kind != WritableFieldValueKind.String || string.IsNullOrWhiteSpace(value.StringValue))
            throw Invalid("invalid_record", "title must be a non-blank string.");
        return value.StringValue!;
    }

    private static IReadOnlyDictionary<string, WritableFieldValue> RequireObject(
        WritableFieldValue value,
        string code) =>
        value.Kind == WritableFieldValueKind.Object && value.ObjectValue is not null
            ? value.ObjectValue
            : throw Invalid(code, "The value must be an object.");

    private static Guid[] CharacterIds(IEnumerable<JournalParticipant> links) =>
        links.Where(link => link.CharacterId is not null)
            .Select(link => link.CharacterId!.Value)
            .Distinct()
            .ToArray();

    private static void CheckFields(IReadOnlyDictionary<string, WritableFieldValue> fields, params string[] allowed)
    {
        foreach (var field in fields.Keys)
            if (!allowed.Contains(field, StringComparer.Ordinal))
                throw Invalid("non_writable_field", $"The field '{field}' is not writable.");
    }

    private static T Domain<T>(Func<T> action)
    {
        try
        {
            return action();
        }
        catch (JournalDomainException exception)
        {
            throw Invalid(exception.Code, exception.Message);
        }
    }

    private static void Domain(Action action)
    {
        try
        {
            action();
        }
        catch (JournalDomainException exception)
        {
            throw Invalid(exception.Code, exception.Message);
        }
    }

    private static ApplicationFailureException NotFound() =>
        Failure(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");

    private static ApplicationFailureException Forbidden() =>
        Failure(ApplicationFailureCategory.Forbidden, "journal_write_denied", "The record cannot be managed in this context.");

    private static ApplicationFailureException Invalid(string code, string message) =>
        Failure(ApplicationFailureCategory.InvalidInput, code, message);

    private static ApplicationFailureException Failure(
        ApplicationFailureCategory category,
        string code,
        string message) => new(category, code, message);

    private sealed record CreateInput(
        JournalKind Kind,
        string Title,
        bool Closed,
        IReadOnlyList<ParticipantWithSide> Participants,
        GameDate? Deadline);

    private sealed record PutInput(string Title, bool Closed, GameDate? Deadline);

    private sealed record PatchInput(string? Title, bool? Closed, DeadlinePatch? Deadline);

    private sealed record DeadlinePatch(bool IsNull, IReadOnlyDictionary<string, WritableFieldValue>? Fields);
}
