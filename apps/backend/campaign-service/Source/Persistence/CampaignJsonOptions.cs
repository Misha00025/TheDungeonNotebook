using System.Text.Json;
using System.Text.Json.Serialization;
using Tdn.Campaigns.Computation;

namespace Tdn.Campaigns.Persistence;

internal static class CampaignJsonOptions
{
    internal static readonly JsonSerializerOptions Web = CreateWeb();

    private static JsonSerializerOptions CreateWeb()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        options.Converters.Add(new FieldSourceJsonConverter());
        return options;
    }
}
