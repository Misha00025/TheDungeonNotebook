using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http;
using Tdn.Bff.Errors;
using Tdn.Bff.Security;
using Tdn.Bff.Sessions;

namespace Tdn.Bff.PatManagement;

public sealed class PatManagementService(
    IHttpClientFactory clients,
    IConfiguration configuration,
    PatManagementConfiguration settings,
    ISessionTokenService tokens)
{
    private const string AccountClientName = "pat-management-account";
    private const string GatewayClientName = "pat-management-campaign-check";

    public async Task<IResult> ListAsync(HttpContext context)
    {
        using var account = await CreateAccountRequestAsync(context, HttpMethod.Get, "internal/account/pats").ConfigureAwait(false);
        using var response = await SendAsync(account, context.RequestAborted).ConfigureAwait(false);
        if (response.StatusCode != HttpStatusCode.OK)
            return UpstreamStatus(response.StatusCode);
        var body = await ReadJsonSuccessAsync(response, JsonValueKind.Array, context.RequestAborted).ConfigureAwait(false);
        return body is null ? InvalidUpstream() : Results.Bytes(body, "application/json");
    }

    public async Task<IResult> CreateAsync(HttpContext context, IAntiforgeryRequestValidator antiforgery)
    {
        await antiforgery.ValidateUnsafeRequestAsync(context).ConfigureAwait(false);
        var input = await ReadRequestJsonAsync(context).ConfigureAwait(false);
        if (input is null || input["name"] is not JsonValue name || !name.TryGetValue<string>(out var nameValue) ||
            string.IsNullOrWhiteSpace(nameValue) ||
            input["campaignId"] is { } campaign && campaign.GetValueKind() is not (JsonValueKind.Null or JsonValueKind.Number) ||
            input["campaignId"] is JsonValue campaignNumber && campaignNumber.GetValueKind() == JsonValueKind.Number &&
                (!campaignNumber.TryGetValue<int>(out var campaignId) || campaignId <= 0) ||
            input["permissions"] is not JsonArray permissions || permissions.Count == 0 ||
            permissions.Any(permission => permission is not JsonValue value || !value.TryGetValue<string>(out _)))
            return Results.StatusCode(StatusCodes.Status400BadRequest);

        if (input["campaignId"] is JsonValue requestedCampaign && requestedCampaign.TryGetValue<int>(out var id))
        {
            var campaignResult = await CheckCampaignAsync(context, id).ConfigureAwait(false);
            if (campaignResult is not null)
                return campaignResult;
        }

        using var request = new HttpRequestMessage(HttpMethod.Post, "internal/account/pats")
        {
            Content = JsonContent(input)
        };
        await AddCredentialsAsync(context, request).ConfigureAwait(false);
        using var response = await SendAsync(request, context.RequestAborted).ConfigureAwait(false);
        if (response.StatusCode != HttpStatusCode.Created)
            return UpstreamStatus(response.StatusCode);
        var body = await ReadJsonSuccessAsync(response, JsonValueKind.Object, context.RequestAborted).ConfigureAwait(false);
        return body is null
            ? InvalidUpstream()
            : Results.Content(Encoding.UTF8.GetString(body), "application/json", Encoding.UTF8, StatusCodes.Status201Created);
    }

    public async Task<IResult> UpdateAsync(HttpContext context, Guid id, IAntiforgeryRequestValidator antiforgery)
    {
        await antiforgery.ValidateUnsafeRequestAsync(context).ConfigureAwait(false);
        var input = await ReadRequestJsonAsync(context).ConfigureAwait(false);
        if (input is null || input["permissions"] is not JsonArray permissions || permissions.Count == 0 ||
            permissions.Any(permission => permission is not JsonValue value || !value.TryGetValue<string>(out _)))
            return Results.StatusCode(StatusCodes.Status400BadRequest);
        using var request = new HttpRequestMessage(HttpMethod.Put, $"internal/account/pats/{id:D}") { Content = JsonContent(input) };
        await AddCredentialsAsync(context, request).ConfigureAwait(false);
        using var response = await SendAsync(request, context.RequestAborted).ConfigureAwait(false);
        return response.StatusCode == HttpStatusCode.NoContent
            ? Results.NoContent()
            : UpstreamStatus(response.StatusCode);
    }

    public async Task<IResult> DeleteAsync(HttpContext context, Guid id, IAntiforgeryRequestValidator antiforgery)
    {
        await antiforgery.ValidateUnsafeRequestAsync(context).ConfigureAwait(false);
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"internal/account/pats/{id:D}");
        await AddCredentialsAsync(context, request).ConfigureAwait(false);
        using var response = await SendAsync(request, context.RequestAborted).ConfigureAwait(false);
        return response.StatusCode == HttpStatusCode.NoContent
            ? Results.NoContent()
            : UpstreamStatus(response.StatusCode);
    }

    private async Task<HttpRequestMessage> CreateAccountRequestAsync(HttpContext context, HttpMethod method, string path)
    {
        var request = new HttpRequestMessage(method, path);
        await AddCredentialsAsync(context, request).ConfigureAwait(false);
        return request;
    }

    private async Task AddCredentialsAsync(HttpContext context, HttpRequestMessage request)
    {
        if (!settings.Enabled || settings.AccountServiceAddress is null || settings.ApiKey is null)
            throw new DependencyUnavailableException();
        var sessionKey = context.User.FindFirst(BffAuthenticationDefaults.SessionClaim)?.Value;
        if (string.IsNullOrWhiteSpace(sessionKey))
            throw new AuthenticationRequiredException();
        var accessToken = await tokens.GetAccessTokenAsync(sessionKey, context.RequestAborted).ConfigureAwait(false);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        request.Headers.Add("X-Pat-Management-Key", settings.ApiKey);
        var relativeRequestUri = request.RequestUri ?? throw new DependencyUnavailableException();
        request.RequestUri = new Uri(settings.AccountServiceAddress, relativeRequestUri);
    }

    private async Task<IResult?> CheckCampaignAsync(HttpContext context, int campaignId)
    {
        var address = configuration["ReverseProxy:Clusters:gateway:Destinations:gateway:Address"];
        if (!Uri.TryCreate(address, UriKind.Absolute, out var gatewayAddress))
            throw new DependencyUnavailableException();
        var sessionKey = context.User.FindFirst(BffAuthenticationDefaults.SessionClaim)?.Value;
        if (string.IsNullOrWhiteSpace(sessionKey))
            throw new AuthenticationRequiredException();
        var token = await tokens.GetAccessTokenAsync(sessionKey, context.RequestAborted).ConfigureAwait(false);
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(gatewayAddress, $"api/campaigns/{campaignId}"));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var response = await SendAsync(GatewayClientName, request, context.RequestAborted).ConfigureAwait(false);
        return response.IsSuccessStatusCode ? null : UpstreamStatus(response.StatusCode);
    }

    private async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
        await SendAsync(AccountClientName, request, cancellationToken).ConfigureAwait(false);

    private async Task<HttpResponseMessage> SendAsync(string clientName, HttpRequestMessage request, CancellationToken cancellationToken)
    {
        try
        {
            return await clients.CreateClient(clientName).SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken).ConfigureAwait(false);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception exception) when (exception is HttpRequestException or OperationCanceledException)
        {
            throw new DependencyUnavailableException(exception);
        }
    }

    private static async Task<JsonObject?> ReadRequestJsonAsync(HttpContext context)
    {
        if (!IsJson(context.Request.ContentType))
            return null;
        try
        {
            return await JsonNode.ParseAsync(context.Request.Body, cancellationToken: context.RequestAborted).ConfigureAwait(false) as JsonObject;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static async Task<byte[]?> ReadJsonSuccessAsync(HttpResponseMessage response, JsonValueKind expectedRoot, CancellationToken cancellationToken)
    {
        if (!IsJson(response.Content.Headers.ContentType?.MediaType))
            return null;
        var body = await response.Content.ReadAsByteArrayAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            using var document = JsonDocument.Parse(body);
            return document.RootElement.ValueKind == expectedRoot ? body : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static bool IsJson(string? contentType) =>
        MediaTypeHeaderValue.TryParse(contentType, out var parsed) &&
        parsed.MediaType is string mediaType &&
        (mediaType.Equals("application/json", StringComparison.OrdinalIgnoreCase) ||
         mediaType.EndsWith("+json", StringComparison.OrdinalIgnoreCase));

    private static StringContent JsonContent(JsonObject value) =>
        new(value.ToJsonString(), Encoding.UTF8, "application/json");

    private static IResult UpstreamStatus(HttpStatusCode status)
    {
        var code = (int)status;
        return code is >= 400 and < 500
            ? Results.StatusCode(code)
            : throw new DependencyUnavailableException();
    }

    private static IResult InvalidUpstream() =>
        Results.Json(new { code = "invalid_upstream_response" }, statusCode: StatusCodes.Status502BadGateway);
}
