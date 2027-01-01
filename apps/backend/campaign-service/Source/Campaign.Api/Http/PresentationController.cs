using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Views;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/system/presentation")]
public sealed class PresentationController(PresentationApplicationService presentation) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(int campaignId, CancellationToken cancellationToken) =>
        Ok(await presentation.GetAsync(DefinitionHttp.ReadSubject(Request), campaignId, cancellationToken));

    [HttpPut]
    [Consumes("application/json")]
    public async Task<IActionResult> Put(int campaignId, [FromBody] JsonElement body, CancellationToken cancellationToken) =>
        Ok(await presentation.PutAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            ReadSettings(WritableObjectReader.Parse(body)), cancellationToken));

    [HttpPatch]
    [Consumes("application/merge-patch+json")]
    public async Task<IActionResult> Patch(int campaignId, [FromBody] JsonElement body, CancellationToken cancellationToken) =>
        Ok(await presentation.PatchAsync(DefinitionHttp.ReadSubject(Request), campaignId,
            ReadPatch(WritableObjectReader.Parse(body)), cancellationToken));

    [HttpGet("resolve")]
    public async Task<IActionResult> Resolve(int campaignId, CancellationToken cancellationToken)
    {
        if (!Request.Query.TryGetValue("contextKey", out var values) || values.Count != 1 || string.IsNullOrEmpty(values[0]))
            throw new CampaignApiInputException("invalid_context_key", "contextKey must be one non-empty value.");
        var result = await presentation.ResolveAsync(
            DefinitionHttp.ReadSubject(Request), campaignId, values[0], cancellationToken);
        return Ok(new ResolvedResponse(
            result.ContextKey,
            ViewsController.Project(result.View),
            result.ContextParams));
    }

    private static PresentationSettings ReadSettings(WritableFields fields)
    {
        DefinitionHttp.EnsureFields(fields, "defaults", "contextParams");
        var defaultsFields = DefinitionHttp.ReadObject(DefinitionHttp.Required(fields, "defaults", value => value));
        var paramsFields = DefinitionHttp.ReadObject(DefinitionHttp.Required(fields, "contextParams", value => value));
        var defaults = new Dictionary<string, Guid>(StringComparer.Ordinal);
        foreach (var (key, value) in defaultsFields.Values)
            defaults.Add(key, ReadViewId(value));
        var contextParams = paramsFields.Values.ToDictionary(
            pair => pair.Key, pair => pair.Value.JsonValue, StringComparer.Ordinal);
        return new PresentationSettings(defaults, contextParams);
    }

    private static PresentationPatch ReadPatch(WritableFields fields)
    {
        DefinitionHttp.EnsureFields(fields, "defaults", "contextParams");
        var defaults = new Dictionary<string, Guid?>(StringComparer.Ordinal);
        if (fields.Values.TryGetValue("defaults", out var defaultsValue))
        {
            var entries = DefinitionHttp.ReadObject(defaultsValue);
            foreach (var (key, value) in entries.Values)
                defaults.Add(key, value.Kind == WritableFieldValueKind.Null ? null : ReadViewId(value));
        }

        var contextParams = new Dictionary<string, JsonElement>(StringComparer.Ordinal);
        if (fields.Values.TryGetValue("contextParams", out var paramsValue))
        {
            var entries = DefinitionHttp.ReadObject(paramsValue);
            foreach (var (key, value) in entries.Values)
                contextParams.Add(key, value.JsonValue);
        }
        return new PresentationPatch(defaults, contextParams);
    }

    private static Guid ReadViewId(WritableFieldValue value)
    {
        try
        {
            return DefinitionHttp.ParseId(DefinitionHttp.ReadString(value));
        }
        catch (CampaignApiInputException)
        {
            throw new CampaignApiInputException("invalid_view", "Each default must be a non-empty hyphenated view UUID.");
        }
    }

    private sealed record ResolvedResponse(string ContextKey, ViewsController.ViewResponse View, JsonElement? ContextParams);
}
