namespace Tdn.Campaigns.Persistence;

internal static class CampaignMongoFormatV1
{
    internal const string CalendarCollectionName = "campaignCalendars";
    internal const string SettingsCollectionName = "campaignSettings";
    internal const string JournalCollectionName = "journalRecords";

    internal static string JournalDocumentId(Guid recordId) => recordId.ToString("D");
}
