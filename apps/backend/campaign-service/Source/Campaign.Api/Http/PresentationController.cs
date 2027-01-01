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
        {
            try
            {
                defaults.Add(key, DefinitionHttp.ParseId(DefinitionHttp.ReadString(value)));
            }
            catch (CampaignApiInputException)
            {
                throw new CampaignApiInputException("invalid_view", "Each default must be a non-empty hyphenated view UUID.");
            }
        }
        var contextParams = paramsFields.Values.ToDictionary(
            pair => pair.Key, pair => pair.Value.JsonValue, StringComparer.Ordinal);
        return new PresentationSettings(defaults, contextParams);
    }

    private sealed record ResolvedResponse(string ContextKey, ViewsController.ViewResponse View, JsonElement? ContextParams);
}
