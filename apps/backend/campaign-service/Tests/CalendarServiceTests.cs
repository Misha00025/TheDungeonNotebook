using Tdn.Campaigns.Access;
using Tdn.Campaigns.Calendars;
using Tdn.Campaigns.Calendars.V1;
using Tdn.Campaigns.Common;

namespace CampaignService.Tests;

public sealed class CalendarServiceTests
{
    [Fact]
    public async Task ReadLeapMonth()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var rules = new CalendarRules(
            ["Ash", "Oak", "Elm", "Fir", "Yew"],
            [
                new("Ice", 30, 31),
                new("Thaw", null, 2),
                new("Bloom", 20, 22),
                new("Harvest", null, 4)
            ],
            new(3, 5),
            new(new(3, 1, 1), 3));
        var store = new FakeCampaignCalendarStore(7, new CampaignCalendar(rules, new GameDate(3, 1, 30)));
        var service = new CampaignCalendarApplicationService(fixture.Access, store);

        var month = await service.GetMonthAsync(7, new Subject(SubjectType.User, 200), 3, 2, default);

        Assert.Equal("Thaw", month.Months[month.Month - 1]);
        Assert.Equal(2, month.DayCount);
        Assert.Equal(4, month.FirstWeekday);
    }

    [Fact]
    public async Task ShiftAcrossMonth()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var rules = new CalendarRules(
            ["Ash", "Oak", "Elm", "Fir", "Yew"],
            [
                new("Ice", 30, 31),
                new("Thaw", null, 2),
                new("Bloom", 20, 22),
                new("Harvest", null, 4)
            ],
            new(3, 5),
            new(new(3, 1, 1), 3));
        var store = new FakeCampaignCalendarStore(7, new CampaignCalendar(rules, new GameDate(3, 1, 30)));
        var service = new CampaignCalendarApplicationService(fixture.Access, store);

        var updated = await service.ShiftAsync(7, new Subject(SubjectType.User, 100), ShiftFields(3), default);
        var month = await service.GetMonthAsync(7, new Subject(SubjectType.User, 200), 3, 2, default);

        Assert.Equal(new GameDate(3, 2, 2), updated.CurrentDate);
        Assert.Equal(5, updated.CurrentWeekday);
        Assert.Equal(new GameDate(3, 2, 2), store.Calendar!.CurrentDate);
        Assert.Equal("Thaw", month.Months[month.Month - 1]);
        Assert.Equal(2, month.DayCount);
    }

    private static WritableFields ShiftFields(int days) => new(new Dictionary<string, WritableFieldValue>
    {
        ["command"] = new(WritableFieldValueKind.String, StringValue: "shift"),
        ["days"] = new(WritableFieldValueKind.Integer, IntegerValue: days)
    });
}

internal sealed class FakeCampaignCalendarStore(int campaignId, CampaignCalendar? calendar) : ICampaignCalendarStore
{
    public CampaignCalendar? Calendar { get; private set; } = calendar;

    public Task<CampaignCalendar?> GetAsync(int id, CancellationToken cancellationToken) =>
        Task.FromResult(id == campaignId ? Calendar : null);

    public Task<bool> CreateAsync(int id, CampaignCalendar created, CancellationToken cancellationToken)
    {
        if (id != campaignId || Calendar is not null)
            return Task.FromResult(false);
        Calendar = created;
        return Task.FromResult(true);
    }

    public Task<bool> ReplaceIfUnchangedAsync(
        int id,
        CampaignCalendar expected,
        CampaignCalendar replacement,
        CancellationToken cancellationToken)
    {
        if (id != campaignId || Calendar != expected)
            return Task.FromResult(false);
        Calendar = replacement;
        return Task.FromResult(true);
    }

    public Task<bool> DeleteIfUnchangedAsync(int id, CampaignCalendar expected, CancellationToken cancellationToken)
    {
        if (id != campaignId || Calendar != expected)
            return Task.FromResult(false);
        Calendar = null;
        return Task.FromResult(true);
    }
}
