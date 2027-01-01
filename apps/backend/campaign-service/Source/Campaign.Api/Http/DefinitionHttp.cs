using System.Globalization;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Http;

internal static class DefinitionHttp
{
    private static readonly JsonSerializerOptions BindingOptions = new()
    {
        Converters = { new FieldSourceJsonConverter() }
    };

    public static Subject? ReadSubject(HttpRequest request) =>
        SubjectReader.Parse(request.Headers["X-Subject"]);

    public static Guid ParseId(string? value)
    {
        if (value is null || value.Length != 36 ||
            !Guid.TryParseExact(value, "D", out var id) || id == Guid.Empty)
            throw Invalid("A non-empty hyphenated UUID is required.");
        return id;
    }

    public static NamedListQuery ReadNamedListQuery(IQueryCollection query, bool allowImportance = false)
    {
        if (!allowImportance && query.ContainsKey("importance"))
            throw Invalid("importance is only supported by character lists.");

        int? ReadInt(string name)
        {
            var value = ReadQueryValue(query, name);
            if (value is null) return null;
            if (!int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsed))
                throw Invalid($"Query parameter '{name}' must be an integer.");
            return parsed;
        }

        var search = ReadQueryValue(query, "search");
        if (search is not null && string.IsNullOrWhiteSpace(search))
            throw Invalid("search must not be blank.");
        return new NamedListQuery(search, ReadQueryValue(query, "sort"), ReadQueryValue(query, "order"),
            ReadInt("offset"), ReadInt("limit"));
    }

    public static string? ReadQueryValue(IQueryCollection query, string name)
    {
        if (!query.TryGetValue(name, out var values)) return null;
        if (values.Count != 1 || string.IsNullOrEmpty(values[0]))
            throw Invalid($"Query parameter '{name}' must have one non-empty value.");
        return values[0]!;
    }

    public static OkObjectResult Page<T>(
        HttpResponse response, NamedListQuery query, NamedListPage<T> page)
    {
        if (query.Offset is not null || query.Limit is not null)
            response.Headers["X-Total-Count"] = page.Total.ToString(CultureInfo.InvariantCulture);
        return new OkObjectResult(page.Items);
    }

    public static T Required<T>(WritableFields fields, string name, Func<WritableFieldValue, T> read)
        where T : notnull
    {
        if (!fields.Values.TryGetValue(name, out var value) || value.Kind == WritableFieldValueKind.Null)
            throw Invalid($"'{name}' is required and must not be null.");
        return read(value);
    }

    public static T? Optional<T>(WritableFields fields, string name, Func<WritableFieldValue, T> read)
        where T : class
    {
        if (!fields.Values.TryGetValue(name, out var value)) return null;
        if (value.Kind == WritableFieldValueKind.Null)
            throw Invalid($"'{name}' must not be null.");
        return read(value);
    }

    public static void EnsureFields(WritableFields fields, params string[] allowed)
    {
        if (fields.Values.Keys.Any(key => !allowed.Contains(key, StringComparer.Ordinal)))
            throw Invalid("The request contains an unknown or read-only property.");
    }

    public static string ReadString(WritableFieldValue value) =>
        value.Kind == WritableFieldValueKind.String && value.StringValue is { } text
            ? text
            : throw Invalid("A string value is required.");

    public static WritableFields ReadObject(WritableFieldValue value) =>
        value.Kind == WritableFieldValueKind.Object
            ? new WritableFields(value.ObjectValue!)
            : throw Invalid("An object value is required.");

    public static IReadOnlyList<WritableFieldValue> ReadArray(WritableFieldValue value) =>
        value.Kind == WritableFieldValueKind.Array
            ? value.ArrayValue!
            : throw Invalid("An array value is required.");

    public static T ReadEnum<T>(WritableFieldValue value) where T : struct, Enum
    {
        return ParseEnum<T>(ReadString(value));
    }

    public static T ParseEnum<T>(string text) where T : struct, Enum =>
        Enum.GetNames<T>().Contains(text, StringComparer.Ordinal) &&
        Enum.TryParse<T>(text, out var result)
            ? result
            : throw Invalid("An exact declared enum name is required.");

    public static FieldSource ReadFieldSource(WritableFieldValue value)
    {
        try
        {
            return JsonSerializer.Deserialize<FieldSource>(value.JsonValue, BindingOptions)
                ?? throw Invalid("A field source is required.");
        }
        catch (JsonException)
        {
            throw new CampaignApiInputException("invalid_binding", "A field source is invalid.");
        }
    }

    public static CampaignApiInputException Invalid(string message) => new("invalid_request", message);
}
