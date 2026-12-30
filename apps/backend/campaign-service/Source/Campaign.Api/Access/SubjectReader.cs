using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Primitives;

namespace Tdn.Campaigns.Access;

public static class SubjectReader
{
    private static readonly JsonSerializerOptions WireOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow
    };

    private static readonly JsonSerializerOptions SubjectTypeOptions = new()
    {
        Converters = { new JsonStringEnumConverter() }
    };

    public static Subject? Parse(StringValues values)
    {
        if (values.Count == 0)
            return null;
        if (values.Count != 1)
            throw new InvalidSubjectHeaderException("X-Subject must have exactly one value.");
        if (string.IsNullOrWhiteSpace(values[0]))
            throw Invalid();
        return Parse(values[0]);
    }

    public static Subject? Parse(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
            return null;

        try
        {
            using var document = JsonDocument.Parse(value);
            if (document.RootElement.ValueKind != JsonValueKind.Object)
                throw Invalid();

            var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var property in document.RootElement.EnumerateObject())
                if (!names.Add(property.Name))
                    throw Invalid();

            var wire = JsonSerializer.Deserialize<SubjectWire>(value, WireOptions) ?? throw Invalid();
            if (wire.Type.ValueKind is not (JsonValueKind.String or JsonValueKind.Number) ||
                wire.Id.ValueKind != JsonValueKind.Number ||
                !wire.Id.TryGetInt32(out var id))
                throw Invalid();
            var type = JsonSerializer.Deserialize<SubjectType>(wire.Type.GetRawText(), SubjectTypeOptions);

            int? campaignId = null;
            if (wire.CampaignId.ValueKind != JsonValueKind.Undefined)
            {
                if (wire.CampaignId.ValueKind != JsonValueKind.Number ||
                    !wire.CampaignId.TryGetInt32(out var scope))
                    throw Invalid();
                campaignId = scope;
            }

            return new Subject(type, id, campaignId);
        }
        catch (JsonException)
        {
            throw Invalid();
        }
    }

    private static InvalidSubjectHeaderException Invalid() =>
        new("X-Subject must be a valid subject object with an optional integer campaignId.");

    private sealed class SubjectWire
    {
        [JsonRequired]
        [JsonPropertyName("type")]
        public JsonElement Type { get; init; }

        [JsonRequired]
        [JsonPropertyName("id")]
        public JsonElement Id { get; init; }

        [JsonPropertyName("campaignId")]
        public JsonElement CampaignId { get; init; }
    }
}

public sealed class InvalidSubjectHeaderException(string message) : Exception(message)
{
}
