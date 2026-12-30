using Tdn.Campaigns.Access;
using Tdn.Campaigns.Calendars.V1;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;

namespace Tdn.Campaigns.Calendars;

public sealed class CampaignCalendarApplicationService(
    ICampaignAccess campaignAccess,
    ICampaignCalendarStore store)
{
    public async Task<CalendarState?> GetAsync(int campaignId, Subject? subject, CancellationToken cancellationToken)
    {
        await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        var calendar = await store.GetAsync(campaignId, cancellationToken);
        return calendar is null ? null : ToState(calendar);
    }

    public async Task<CalendarState> CreateAsync(
        int campaignId,
        Subject? subject,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        await RequireAdminAsync(subject, campaignId, cancellationToken);
        var calendar = ReadComplete(fields);
        Validate(calendar, rulesChanged: true, currentDateSpecified: true);
        if (!await store.CreateAsync(campaignId, calendar, cancellationToken))
            throw Failure(ApplicationFailureCategory.Conflict, "calendar_already_exists", "A calendar is already configured.");
        return ToState(calendar);
    }

    public async Task<CalendarState> PutAsync(
        int campaignId,
        Subject? subject,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        await RequireAdminAsync(subject, campaignId, cancellationToken);
        var current = await RequireCalendarAsync(campaignId, cancellationToken);
        var replacement = ReadComplete(fields);
        Validate(replacement, rulesChanged: true, currentDateSpecified: true);
        return await UpdateAsync(campaignId, current, _ => replacement, true, true, cancellationToken);
    }

    public async Task<CalendarState> PatchAsync(
        int campaignId,
        Subject? subject,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        await RequireAdminAsync(subject, campaignId, cancellationToken);
        var current = await RequireCalendarAsync(campaignId, cancellationToken);
        ValidatePatchShape(fields);
        var rulesChanged = fields.Values.ContainsKey("rules");
        var dateSpecified = fields.Values.ContainsKey("currentDate");
        return await UpdateAsync(
            campaignId,
            current,
            current => Merge(current, fields),
            rulesChanged,
            dateSpecified,
            cancellationToken);
    }

    public async Task DeleteAsync(int campaignId, Subject? subject, CancellationToken cancellationToken)
    {
        await RequireAdminAsync(subject, campaignId, cancellationToken);
        var current = await RequireCalendarAsync(campaignId, cancellationToken);
        while (!await store.DeleteIfUnchangedAsync(campaignId, current, cancellationToken))
            current = await RequireCalendarAsync(campaignId, cancellationToken);
    }

    public async Task<CalendarMonthProjection> GetMonthAsync(
        int campaignId,
        Subject? subject,
        int year,
        int month,
        CancellationToken cancellationToken)
    {
        await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        var calendar = await RequireCalendarAsync(campaignId, cancellationToken);
        Validate(calendar, rulesChanged: false, currentDateSpecified: true);
        try
        {
            return CalendarMath.Month(calendar.Rules, year, month);
        }
        catch (CalendarDomainException exception)
        {
            throw ToFailure(exception);
        }
    }

    public async Task<CalendarState> ShiftAsync(
        int campaignId,
        Subject? subject,
        WritableFields fields,
        CancellationToken cancellationToken)
    {
        await RequireAdminAsync(subject, campaignId, cancellationToken);
        var current = await RequireCalendarAsync(campaignId, cancellationToken);
        var days = ReadShift(fields);
        return await UpdateAsync(
            campaignId,
            current,
            current =>
            {
                try
                {
                    return current with
                    {
                        CurrentDate = CalendarMath.Shift(current.Rules, current.CurrentDate, days)
                    };
                }
                catch (CalendarDomainException exception)
                {
                    throw ToFailure(exception);
                }
            },
            rulesChanged: false,
            currentDateSpecified: true,
            cancellationToken);
    }

    private async Task<CalendarState> UpdateAsync(
        int campaignId,
        CampaignCalendar current,
        Func<CampaignCalendar, CampaignCalendar> change,
        bool rulesChanged,
        bool currentDateSpecified,
        CancellationToken cancellationToken)
    {
        while (true)
        {
            var replacement = change(current);
            Validate(replacement, rulesChanged, currentDateSpecified);
            if (replacement == current)
                return ToState(current);
            if (await store.ReplaceIfUnchangedAsync(campaignId, current, replacement, cancellationToken))
                return ToState(replacement);
            current = await RequireCalendarAsync(campaignId, cancellationToken);
        }
    }

    private async Task<CampaignCalendar> RequireCalendarAsync(int campaignId, CancellationToken cancellationToken) =>
        await store.GetAsync(campaignId, cancellationToken) ??
        throw Failure(ApplicationFailureCategory.NotFound, "calendar_not_found", "The campaign has no configured calendar.");

    private async Task RequireAdminAsync(Subject? subject, int campaignId, CancellationToken cancellationToken)
    {
        var access = await campaignAccess.GetAccessAsync(subject, campaignId, cancellationToken);
        if (!access.IsAdmin)
            throw Failure(ApplicationFailureCategory.Forbidden, "forbidden", "The operation is not permitted.");
    }

    private static CalendarState ToState(CampaignCalendar calendar)
    {
        Validate(calendar, rulesChanged: false, currentDateSpecified: true);
        return new CalendarState(
            calendar.Rules,
            calendar.CurrentDate,
            CalendarMath.Weekday(calendar.Rules, calendar.CurrentDate));
    }

    private static void Validate(CampaignCalendar calendar, bool rulesChanged, bool currentDateSpecified)
    {
        try
        {
            CalendarMath.ValidateRules(calendar.Rules);
            CalendarMath.ValidateAnchor(calendar.Rules);
            CalendarMath.ValidateDate(calendar.Rules, calendar.CurrentDate);
        }
        catch (CalendarDomainException exception) when (
            exception.Code == "invalid_calendar_date" && rulesChanged && !currentDateSpecified)
        {
            throw Failure(
                ApplicationFailureCategory.Conflict,
                "current_date_invalidated",
                "The saved current date is invalid under the proposed rules.");
        }
        catch (CalendarDomainException exception)
        {
            throw ToFailure(exception);
        }
    }

    private static CampaignCalendar ReadComplete(WritableFields fields)
    {
        CheckFields(fields.Values, "rules", "currentDate");
        if (!fields.Values.TryGetValue("rules", out var rulesValue))
            throw Invalid("invalid_calendar_rules", "rules is required.");
        if (!fields.Values.TryGetValue("currentDate", out var dateValue))
            throw Invalid("invalid_calendar_date", "currentDate is required.");
        return new CampaignCalendar(ReadRules(RequireObject(rulesValue, "invalid_calendar_rules")), ReadDate(RequireObject(dateValue, "invalid_calendar_date")));
    }

    private static CampaignCalendar Merge(CampaignCalendar current, WritableFields patch)
    {
        var rules = patch.Values.TryGetValue("rules", out var rulesValue)
            ? MergeRules(current.Rules, RequireObject(rulesValue, "invalid_calendar_rules"))
            : current.Rules;
        var date = patch.Values.TryGetValue("currentDate", out var dateValue)
            ? MergeDate(current.CurrentDate, RequireObject(dateValue, "invalid_calendar_date"))
            : current.CurrentDate;
        return new CampaignCalendar(rules, date);
    }

    private static CalendarRules ReadRules(IReadOnlyDictionary<string, WritableFieldValue> fields)
    {
        CheckFields(fields, "weekdays", "months", "leapCycle", "anchor");
        if (!fields.TryGetValue("weekdays", out var weekdaysValue) ||
            !fields.TryGetValue("months", out var monthsValue) ||
            !fields.TryGetValue("anchor", out var anchorValue))
            throw Invalid("invalid_calendar_rules", "weekdays, months and anchor are required.");
        var weekdays = ReadStringArray(weekdaysValue, "invalid_calendar_rules");
        var months = ReadMonthArray(monthsValue);
        var cycle = fields.TryGetValue("leapCycle", out var cycleValue)
            ? ReadCycle(cycleValue)
            : null;
        return new CalendarRules(weekdays, months, cycle, ReadAnchor(RequireObject(anchorValue, "invalid_calendar_anchor")));
    }

    private static CalendarRules MergeRules(
        CalendarRules current,
        IReadOnlyDictionary<string, WritableFieldValue> patch)
    {
        CheckFields(patch, "weekdays", "months", "leapCycle", "anchor");
        var weekdays = patch.TryGetValue("weekdays", out var weekdaysValue)
            ? ReadStringArray(weekdaysValue, "invalid_calendar_rules")
            : current.Weekdays;
        var months = patch.TryGetValue("months", out var monthsValue)
            ? ReadMonthArray(monthsValue)
            : current.Months;
        var cycle = current.LeapCycle;
        if (patch.TryGetValue("leapCycle", out var cycleValue))
            cycle = cycleValue.Kind == WritableFieldValueKind.Null
                ? null
                : MergeCycle(cycle, RequireObject(cycleValue, "invalid_calendar_rules"));
        var anchor = patch.TryGetValue("anchor", out var anchorValue)
            ? MergeAnchor(current.Anchor, RequireObject(anchorValue, "invalid_calendar_anchor"))
            : current.Anchor;
        return new CalendarRules(weekdays, months, cycle, anchor);
    }

    private static CalendarAnchor ReadAnchor(IReadOnlyDictionary<string, WritableFieldValue> fields)
    {
        CheckFields(fields, "date", "weekday");
        if (!fields.TryGetValue("date", out var date) || !fields.TryGetValue("weekday", out var weekday))
            throw Invalid("invalid_calendar_anchor", "anchor date and weekday are required.");
        return new CalendarAnchor(ReadDate(RequireObject(date, "invalid_calendar_anchor"), "invalid_calendar_anchor"), ReadPositiveInt(weekday, "invalid_calendar_anchor"));
    }

    private static CalendarAnchor MergeAnchor(CalendarAnchor current, IReadOnlyDictionary<string, WritableFieldValue> patch)
    {
        CheckFields(patch, "date", "weekday");
        var date = patch.TryGetValue("date", out var dateValue)
            ? MergeDate(current.Date, RequireObject(dateValue, "invalid_calendar_anchor"), "invalid_calendar_anchor")
            : current.Date;
        var weekday = patch.TryGetValue("weekday", out var weekdayValue)
            ? ReadPositiveInt(weekdayValue, "invalid_calendar_anchor")
            : current.Weekday;
        return new CalendarAnchor(date, weekday);
    }

    private static CalendarCycle? ReadCycle(WritableFieldValue value)
    {
        if (value.Kind == WritableFieldValueKind.Null)
            return null;
        var fields = RequireObject(value, "invalid_calendar_rules");
        CheckFields(fields, "firstYear", "interval");
        if (!fields.TryGetValue("firstYear", out var firstYear) || !fields.TryGetValue("interval", out var interval))
            throw Invalid("invalid_calendar_rules", "leapCycle requires firstYear and interval.");
        return new CalendarCycle(ReadPositiveInt(firstYear, "invalid_calendar_rules"), ReadPositiveInt(interval, "invalid_calendar_rules"));
    }

    private static CalendarCycle MergeCycle(CalendarCycle? current, IReadOnlyDictionary<string, WritableFieldValue> patch)
    {
        CheckFields(patch, "firstYear", "interval");
        if (current is null)
            return ReadCycle(new WritableFieldValue(WritableFieldValueKind.Object, ObjectValue: patch))!;
        return new CalendarCycle(
            patch.TryGetValue("firstYear", out var firstYear) ? ReadPositiveInt(firstYear, "invalid_calendar_rules") : current.FirstYear,
            patch.TryGetValue("interval", out var interval) ? ReadPositiveInt(interval, "invalid_calendar_rules") : current.Interval);
    }

    private static GameDate ReadDate(
        IReadOnlyDictionary<string, WritableFieldValue> fields,
        string code = "invalid_calendar_date")
    {
        CheckFields(fields, "year", "month", "day");
        if (!fields.TryGetValue("year", out var year) ||
            !fields.TryGetValue("month", out var month) ||
            !fields.TryGetValue("day", out var day))
            throw Invalid(code, "A date requires year, month and day.");
        return new GameDate(ReadPositiveInt(year, code), ReadPositiveInt(month, code), ReadPositiveInt(day, code));
    }

    private static GameDate MergeDate(
        GameDate current,
        IReadOnlyDictionary<string, WritableFieldValue> patch,
        string code = "invalid_calendar_date")
    {
        CheckFields(patch, "year", "month", "day");
        return new GameDate(
            patch.TryGetValue("year", out var year) ? ReadPositiveInt(year, code) : current.Year,
            patch.TryGetValue("month", out var month) ? ReadPositiveInt(month, code) : current.Month,
            patch.TryGetValue("day", out var day) ? ReadPositiveInt(day, code) : current.Day);
    }

    private static CalendarMonthRule[] ReadMonthArray(WritableFieldValue value)
    {
        if (value.Kind != WritableFieldValueKind.Array || value.ArrayValue is null)
            throw Invalid("invalid_calendar_rules", "months must be an array.");
        return value.ArrayValue.Select(item =>
        {
            var fields = RequireObject(item, "invalid_calendar_rules");
            CheckFields(fields, "name", "ordinaryDays", "leapDays");
            if (!fields.TryGetValue("name", out var name) || name.Kind != WritableFieldValueKind.String)
                throw Invalid("invalid_calendar_rules", "Each month requires a string name.");
            return new CalendarMonthRule(
                name.StringValue!,
                ReadOptionalPositiveInt(fields, "ordinaryDays", "invalid_calendar_rules"),
                ReadOptionalPositiveInt(fields, "leapDays", "invalid_calendar_rules"));
        }).ToArray();
    }

    private static string[] ReadStringArray(WritableFieldValue value, string code)
    {
        if (value.Kind != WritableFieldValueKind.Array || value.ArrayValue is null)
            throw Invalid(code, "The value must be an array of strings.");
        return value.ArrayValue.Select(item =>
        {
            if (item.Kind != WritableFieldValueKind.String)
                throw Invalid(code, "The value must be an array of strings.");
            return item.StringValue!;
        }).ToArray();
    }

    private static int? ReadOptionalPositiveInt(
        IReadOnlyDictionary<string, WritableFieldValue> fields,
        string field,
        string code)
    {
        if (!fields.TryGetValue(field, out var value) || value.Kind == WritableFieldValueKind.Null)
            return null;
        return ReadPositiveInt(value, code);
    }

    private static int ReadPositiveInt(WritableFieldValue value, string code)
    {
        if (value.Kind != WritableFieldValueKind.Integer || value.IntegerValue is not int number || number < 1)
            throw Invalid(code, "The value must be a positive Int32.");
        return number;
    }

    private static int ReadShift(WritableFields fields)
    {
        CheckFields(fields.Values, "command", "days");
        if (!fields.Values.TryGetValue("command", out var command) ||
            command.Kind != WritableFieldValueKind.String ||
            command.StringValue != "shift" ||
            !fields.Values.TryGetValue("days", out var days) ||
            days.Kind != WritableFieldValueKind.Integer ||
            days.IntegerValue is not int result)
            throw Invalid("invalid_day_command", "The command must be shift with signed Int32 days.");
        return result;
    }

    private static IReadOnlyDictionary<string, WritableFieldValue> RequireObject(
        WritableFieldValue value,
        string code) =>
        value.Kind == WritableFieldValueKind.Object && value.ObjectValue is not null
            ? value.ObjectValue
            : throw Invalid(code, "The value must be an object.");

    private static void ValidatePatchShape(WritableFields fields) =>
        CheckFields(fields.Values, "rules", "currentDate");

    private static void CheckFields(
        IReadOnlyDictionary<string, WritableFieldValue> fields,
        params string[] allowed)
    {
        foreach (var field in fields.Keys)
            if (!allowed.Contains(field, StringComparer.Ordinal))
                throw NonWritable(field);
    }

    private static ApplicationFailureException ToFailure(CalendarDomainException exception) =>
        exception.Code switch
        {
            "current_date_invalidated" or "calendar_already_exists" =>
                Failure(ApplicationFailureCategory.Conflict, exception.Code, exception.Message),
            "calendar_not_found" =>
                Failure(ApplicationFailureCategory.NotFound, exception.Code, exception.Message),
            _ => Failure(ApplicationFailureCategory.InvalidInput, exception.Code, exception.Message)
        };

    private static ApplicationFailureException NonWritable(string field) =>
        Failure(ApplicationFailureCategory.InvalidInput, "non_writable_field", $"The field '{field}' is not writable.");

    private static ApplicationFailureException Invalid(string code, string message) =>
        Failure(ApplicationFailureCategory.InvalidInput, code, message);

    private static ApplicationFailureException Failure(
        ApplicationFailureCategory category,
        string code,
        string message) => new(category, code, message);
}
