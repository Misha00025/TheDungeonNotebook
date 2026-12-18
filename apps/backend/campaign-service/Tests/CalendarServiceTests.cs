using System.Text.Json;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Calendar;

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
        var store = new FakeCalendarStore(new CalendarEntity
        {
            CampaignId = 7,
            Revision = 1,
            RulesJson = JsonSerializer.Serialize(rules, new JsonSerializerOptions(JsonSerializerDefaults.Web)),
            CurrentYear = 3,
            CurrentMonth = 1,
            CurrentDay = 30
        });
        var service = new CalendarService(new Tdn.Campaigns.Campaigns.CampaignService(fixture.Campaigns), store);

        var month = await service.GetMonthAsync(new Subject(SubjectType.User, 200), 7, 3, 2, default);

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
        var store = new FakeCalendarStore(new CalendarEntity
        {
            CampaignId = 7,
            Revision = 1,
            RulesJson = JsonSerializer.Serialize(rules, new JsonSerializerOptions(JsonSerializerDefaults.Web)),
            CurrentYear = 3,
            CurrentMonth = 1,
            CurrentDay = 30
        });
        var service = new CalendarService(new Tdn.Campaigns.Campaigns.CampaignService(fixture.Campaigns), store);

        var updated = await service.ShiftAsync(new Subject(SubjectType.User, 100), 7, new(1, "shift", 3), default);
        var month = await service.GetMonthAsync(new Subject(SubjectType.User, 200), 7, 3, 2, default);

        Assert.Equal(new CalendarDate(3, 2, 2), updated.CurrentDate);
        Assert.Equal(5, updated.CurrentWeekday);
        Assert.Equal(3, store.Entity.CurrentYear);
        Assert.Equal(2, store.Entity.CurrentMonth);
        Assert.Equal(2, store.Entity.CurrentDay);
        Assert.Equal("Thaw", month.Months[month.Month - 1]);
        Assert.Equal(2, month.DayCount);
    }

    private sealed class FakeCalendarStore(CalendarEntity entity) : ICalendarStore
    {
        public CalendarEntity Entity => entity;

        public Task<CalendarEntity?> GetAsync(int campaignId, CancellationToken ct) =>
            Task.FromResult<CalendarEntity?>(campaignId == entity.CampaignId ? entity : null);

        public Task<(CalendarWriteResult Result, CalendarEntity? Entity)> CreateAsync(int campaignId, CalendarRules rules, CalendarDate date, CancellationToken ct) =>
            throw new NotSupportedException();

        public Task<(CalendarWriteResult Result, CalendarEntity? Entity)> ReplaceRulesAsync(int campaignId, long expected, CalendarRules rules, CancellationToken ct) =>
            throw new NotSupportedException();

        public Task<(CalendarWriteResult Result, CalendarEntity? Entity)> SetDateAsync(int campaignId, long expected, CalendarDate date, CancellationToken ct)
        {
            if (campaignId != entity.CampaignId) return Task.FromResult((CalendarWriteResult.CampaignMissing, (CalendarEntity?)null));
            if (entity.Revision != expected) return Task.FromResult((CalendarWriteResult.Conflict, (CalendarEntity?)null));
            entity.Revision++;
            entity.CurrentYear = date.Year;
            entity.CurrentMonth = date.Month;
            entity.CurrentDay = date.Day;
            return Task.FromResult((CalendarWriteResult.Success, (CalendarEntity?)entity));
        }

        public Task<CalendarWriteResult> DeleteAsync(int campaignId, long expected, CancellationToken ct) =>
            throw new NotSupportedException();
    }
}
