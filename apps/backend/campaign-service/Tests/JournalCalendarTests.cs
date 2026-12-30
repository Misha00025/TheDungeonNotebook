using Tdn.Campaigns.Access;
using Tdn.Campaigns.Calendars;
using Tdn.Campaigns.Calendars.V1;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Journal;

namespace CampaignService.Tests;

public sealed class JournalCalendarTests
{
    [Fact]
    public async Task CalendarRuleChangePreservesJournalDeadlineCoordinates()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var savedRules = Rules(30);
        var proposedRules = Rules(28);
        var today = new GameDate(3, 1, 20);
        var deadline = new GameDate(3, 1, 30);
        var record = JournalRecord.Create(
            Guid.NewGuid(), 7, (int)SubjectType.Admin, 1, JournalKind.Promise,
            "Repay the debt", closed: true, deadline: deadline);
        var calendarStore = new FakeCampaignCalendarStore(7, new CampaignCalendar(savedRules, today));
        var journalStore = new JournalServiceTests.FakeJournalStore();
        journalStore.Seed(record, []);
        var journal = new JournalApplicationService(
            fixture.Access,
            journalStore,
            new JournalServiceTests.FakeJournalCharacterReadStore(fixture.Resources),
            new JournalServiceTests.FakeJournalDataStore(),
            calendarStore);
        var calendar = new CampaignCalendarApplicationService(fixture.Access, calendarStore);

        CalendarMath.ValidateDate(savedRules, today);
        CalendarMath.ValidateDate(savedRules, savedRules.Anchor.Date);
        CalendarMath.ValidateDate(savedRules, deadline);
        CalendarMath.ValidateDate(proposedRules, today);
        CalendarMath.ValidateDate(proposedRules, proposedRules.Anchor.Date);

        var changed = await calendar.PatchAsync(7, new Subject(SubjectType.Admin, 1), RulesPatch(28), default);
        var read = await journal.GetAsync(new Subject(SubjectType.Admin, 1), 7, record.Id, default);

        Assert.Equal(28, changed.Rules.Months[0].OrdinaryDays);
        Assert.Equal(today, changed.CurrentDate);
        Assert.Equal(record.Id, read.Metadata.Id);
        Assert.Equal("Repay the debt", read.Metadata.Title);
        Assert.True(read.Metadata.Closed);
        Assert.Equal(new JournalDateView(3, 1, 30), read.Metadata.Deadline);
    }

    private static CalendarRules Rules(int days) => new(
        ["Moonday", "Twosday", "Windsday", "Thorsday", "Freesday", "Sunsday", "Starsday"],
        [new CalendarMonthRule("Thaw", days, null)],
        null,
        new CalendarAnchor(new GameDate(3, 1, 10), 1));

    private static WritableFields RulesPatch(int days) => new(new Dictionary<string, WritableFieldValue>
    {
        ["rules"] = Object(("months", new WritableFieldValue(
            WritableFieldValueKind.Array,
            ArrayValue:
            [
                Object(
                    ("name", Text("Thaw")),
                    ("ordinaryDays", new WritableFieldValue(WritableFieldValueKind.Integer, IntegerValue: days)),
                    ("leapDays", new WritableFieldValue(WritableFieldValueKind.Null)))
            ])))
    });

    private static WritableFieldValue Text(string value) =>
        new(WritableFieldValueKind.String, StringValue: value);

    private static WritableFieldValue Object(params (string Key, WritableFieldValue Value)[] fields) =>
        new(WritableFieldValueKind.Object, ObjectValue: fields.ToDictionary(x => x.Key, x => x.Value));
}
