using Tdn.Campaigns.Calendar;
using Tdn.Campaigns.Journal;

namespace CampaignService.Tests;

public sealed class JournalCalendarTests
{
    [Fact]
    public void RejectInvalidatingRules()
    {
        var savedRules = Rules(30);
        var proposedRules = Rules(28);
        var today = new CalendarDate(3, 1, 20);
        var deadline = new CalendarDate(3, 1, 30);
        var record = new JournalRecord
        {
            Id = Guid.NewGuid(),
            CampaignId = 7,
            Kind = JournalKind.Promise,
            Title = "Repay the debt",
            Description = "",
            Closed = true,
            Revision = 4,
            DeadlineYear = deadline.Year,
            DeadlineMonth = deadline.Month,
            DeadlineDay = deadline.Day
        };
        var savedMonth = savedRules.Months[0];
        var anchor = savedRules.Anchor.Date;
        var originalRecord = (record.Id, record.Title, record.Revision, record.Closed,
            record.DeadlineYear, record.DeadlineMonth, record.DeadlineDay);

        CalendarMath.ValidateDate(savedRules, today);
        CalendarMath.ValidateDate(savedRules, anchor);
        CalendarMath.ValidateDate(savedRules, deadline);
        CalendarMath.ValidateDate(proposedRules, today);
        CalendarMath.ValidateDate(proposedRules, proposedRules.Anchor.Date);

        var blocker = Assert.Single(JournalDeadlineRules.InvalidUnder([record], proposedRules));

        Assert.Equal(record.Id, blocker.Id);
        Assert.Equal(record.Title, blocker.Title);
        Assert.Equal(deadline, blocker.Date);
        Assert.Same(savedMonth, savedRules.Months[0]);
        Assert.Equal(30, savedRules.Months[0].OrdinaryDays);
        Assert.Equal(28, proposedRules.Months[0].OrdinaryDays);
        Assert.Equal(originalRecord, (record.Id, record.Title, record.Revision, record.Closed,
            record.DeadlineYear, record.DeadlineMonth, record.DeadlineDay));
    }

    private static CalendarRules Rules(int days) => new(
        ["Moonday", "Twosday", "Windsday", "Thorsday", "Freesday", "Sunsday", "Starsday"],
        [new CalendarMonthRule("Thaw", days, null)],
        null,
        new CalendarAnchor(new CalendarDate(3, 1, 10), 1));
}
