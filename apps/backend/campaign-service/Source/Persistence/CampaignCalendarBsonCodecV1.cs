using System.Text.Json;
using MongoDB.Bson;
using Tdn.Campaigns.Calendars;
using Tdn.Campaigns.Calendars.V1;

namespace Tdn.Campaigns.Persistence;

public static class CampaignCalendarBsonCodecV1
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public static BsonDocument Encode(int campaignId, CampaignCalendar calendar) =>
        new()
        {
            ["_id"] = campaignId,
            ["rules"] = EncodeRules(calendar.Rules),
            ["currentDate"] = EncodeDate(calendar.CurrentDate)
        };

    public static BsonDocument EncodeRules(CalendarRules rules) =>
        BsonDocument.Parse(JsonSerializer.Serialize(rules, JsonOptions));

    public static BsonDocument EncodeDate(GameDate date) =>
        BsonDocument.Parse(JsonSerializer.Serialize(date, JsonOptions));

    public static CampaignCalendar Decode(int campaignId, BsonDocument document)
    {
        try
        {
            if (!document.TryGetValue("_id", out var id) || !id.IsInt32 || id.AsInt32 != campaignId ||
                !document.TryGetValue("rules", out var rules) || !rules.IsBsonDocument ||
                !document.TryGetValue("currentDate", out var currentDate) || !currentDate.IsBsonDocument)
                throw new CampaignCalendarStoreException(unavailable: false);

            var decodedRules = JsonSerializer.Deserialize<CalendarRules>(rules.AsBsonDocument.ToJson(), JsonOptions);
            var decodedDate = JsonSerializer.Deserialize<GameDate>(currentDate.AsBsonDocument.ToJson(), JsonOptions);
            if (decodedRules is null || decodedDate is null)
                throw new CampaignCalendarStoreException(unavailable: false);
            return new CampaignCalendar(decodedRules, decodedDate);
        }
        catch (CampaignCalendarStoreException)
        {
            throw;
        }
        catch (Exception exception) when (exception is JsonException or BsonException or InvalidOperationException or KeyNotFoundException)
        {
            throw new CampaignCalendarStoreException(unavailable: false);
        }
    }
}
