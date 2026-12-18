using System.Text.Json;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Calendar;

public sealed class CalendarService(CampaignService campaigns, ICalendarStore store)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public async Task<CalendarReadDto> GetAsync(Subject? subject, int campaignId, CancellationToken ct)
    {
        await campaigns.GetAccessAsync(subject, campaignId, ct);
        var entity = await store.GetAsync(campaignId, ct);
        return new(entity is null ? null : ToState(entity));
    }

    public async Task<CalendarState> CreateAsync(Subject? subject, int campaignId, CalendarCreateRequest request, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        CalendarMath.ValidateRules(request.Rules);
        CalendarMath.ValidateAnchor(request.Rules);
        CalendarMath.ValidateDate(request.Rules, request.CurrentDate);
        var (result, entity) = await store.CreateAsync(campaignId, request.Rules, request.CurrentDate, ct);
        if (result == CalendarWriteResult.Exists) throw Error(409, "calendar_already_exists", "A calendar is already configured.");
        if (result == CalendarWriteResult.CampaignMissing) throw NotFound();
        return ToState(entity!);
    }

    public async Task<CalendarState> ReplaceRulesAsync(Subject? subject, int campaignId, CalendarReplaceRequest request, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        var current = await RequireCurrent(campaignId, ct);
        CheckRevision(current, request.ExpectedRevision);
        CalendarMath.ValidateRules(request.Rules);
        CalendarMath.ValidateAnchor(request.Rules);
        var savedDate = CurrentDate(current);
        try { CalendarMath.ValidateDate(request.Rules, savedDate); }
        catch (DomainException ex) when (ex.Code == "invalid_calendar_date")
        {
            throw Error(409, "current_date_invalidated", $"The saved current date {savedDate.Year}/{savedDate.Month}/{savedDate.Day} is invalid under the proposed rules.");
        }
        var result = await store.ReplaceRulesAsync(campaignId, request.ExpectedRevision, request.Rules, ct);
        return FinishUpdate(result);
    }

    public async Task<CalendarState> SetDateAsync(Subject? subject, int campaignId, CalendarSetDayRequest request, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        var current = await RequireCurrent(campaignId, ct);
        CheckRevision(current, request.ExpectedRevision);
        var rules = Rules(current);
        CalendarMath.ValidateDate(rules, request.CurrentDate);
        var result = await store.SetDateAsync(campaignId, request.ExpectedRevision, request.CurrentDate, ct);
        return FinishUpdate(result);
    }

    public async Task<CalendarState> ShiftAsync(Subject? subject, int campaignId, CalendarShiftRequest request, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        var current = await RequireCurrent(campaignId, ct);
        CheckRevision(current, request.ExpectedRevision);
        if (request.Command != "shift") throw Error(400, "invalid_day_command", "The day command is not supported.");
        var rules = Rules(current);
        var target = CalendarMath.Shift(rules, CurrentDate(current), request.Days!.Value);
        return FinishUpdate(await store.SetDateAsync(campaignId, request.ExpectedRevision, target, ct));
    }

    public async Task<CalendarMonthView> GetMonthAsync(Subject? subject, int campaignId, int year, int month, CancellationToken ct)
    {
        await campaigns.GetAccessAsync(subject, campaignId, ct);
        if (year < 1 || month < 1) throw CalendarMath.Error("invalid_calendar_month", "The requested month is absent in that year.");
        return CalendarMath.Month(await RequireState(campaignId, ct), year, month);
    }

    public async Task DeleteAsync(Subject? subject, int campaignId, long expectedRevision, CancellationToken ct)
    {
        var access = await campaigns.GetAccessAsync(subject, campaignId, ct);
        EnsureAdmin(access);
        if (expectedRevision < 1 || expectedRevision > 9007199254740991) throw Error(400, "invalid_request", "expectedRevision must be a positive safe integer.");
        var current = await RequireCurrent(campaignId, ct);
        CheckRevision(current, expectedRevision);
        var result = await store.DeleteAsync(campaignId, expectedRevision, ct);
        if (result == CalendarWriteResult.Conflict) throw RevisionConflict();
        if (result == CalendarWriteResult.NotFound) throw CalendarNotFound();
        if (result == CalendarWriteResult.CampaignMissing) throw NotFound();
    }

    private async Task<CalendarState> RequireState(int campaignId, CancellationToken ct) => ToState(await RequireCurrent(campaignId, ct));
    private async Task<CalendarEntity> RequireCurrent(int campaignId, CancellationToken ct) =>
        await store.GetAsync(campaignId, ct) ?? throw CalendarNotFound();
    private static CalendarState FinishUpdate((CalendarWriteResult Result, CalendarEntity? Entity) result)
    {
        if (result.Result == CalendarWriteResult.Conflict) throw RevisionConflict();
        if (result.Result == CalendarWriteResult.NotFound) throw CalendarNotFound();
        if (result.Result == CalendarWriteResult.CampaignMissing) throw NotFound();
        return ToState(result.Entity!);
    }
    private static void CheckRevision(CalendarEntity entity, long expected)
    {
        if (expected < 1 || expected > 9007199254740991) throw Error(400, "invalid_request", "expectedRevision must be a positive safe integer.");
        if (entity.Revision != expected) throw RevisionConflict();
    }
    private static CalendarState ToState(CalendarEntity entity)
    {
        var rules = Rules(entity);
        var date = CurrentDate(entity);
        return new(entity.Revision, rules, date, CalendarMath.Weekday(rules, date));
    }
    private static CalendarRules Rules(CalendarEntity entity) => JsonSerializer.Deserialize<CalendarRules>(entity.RulesJson, JsonOptions)!;
    private static CalendarDate CurrentDate(CalendarEntity entity) => new(entity.CurrentYear, entity.CurrentMonth, entity.CurrentDay);
    private static void EnsureAdmin(CampaignAccess access)
    {
        if (!access.IsAdmin) throw Error(403, "forbidden", "The operation is not permitted.");
    }
    private static DomainException CalendarNotFound() => Error(404, "calendar_not_found", "The campaign has no configured calendar.");
    private static DomainException RevisionConflict() => Error(409, "revision_conflict", "The calendar revision no longer matches.");
    private static DomainException NotFound() => Error(404, "not_found", "The campaign was not found.");
    private static DomainException Error(int status, string code, string message) => new(status, code, message);
}
