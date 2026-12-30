using Tdn.Campaigns.Calendars.V1;

namespace Tdn.Campaigns.Calendars;

public interface ICampaignCalendarStore
{
    Task<CampaignCalendar?> GetAsync(int campaignId, CancellationToken cancellationToken);

    Task<bool> CreateAsync(
        int campaignId,
        CampaignCalendar calendar,
        CancellationToken cancellationToken);

    Task<bool> ReplaceIfUnchangedAsync(
        int campaignId,
        CampaignCalendar expected,
        CampaignCalendar replacement,
        CancellationToken cancellationToken);

    Task<bool> DeleteIfUnchangedAsync(
        int campaignId,
        CampaignCalendar expected,
        CancellationToken cancellationToken);
}

public sealed class CampaignCalendarStoreException(
    bool unavailable,
    bool writeOutcomeUnknown = false) : Exception
{
    public bool Unavailable { get; } = unavailable;
    public bool WriteOutcomeUnknown { get; } = writeOutcomeUnknown;
}
