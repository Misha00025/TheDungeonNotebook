using System.Globalization;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns")]
public sealed class CampaignsController(
    CampaignApplicationService campaigns,
    CampaignMembershipApplicationService memberships,
    CampaignSettingsApplicationService settings,
    CampaignDeletionApplicationService deletion) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<CampaignMetadata>>> List(
        [FromQuery] string? search,
        [FromQuery] string? sort,
        [FromQuery] string? order,
        [FromQuery] int? offset,
        [FromQuery] int? limit,
        CancellationToken cancellationToken)
    {
        var result = await campaigns.ListAsync(
            ReadSubject(),
            new CampaignListQuery(search, sort, order, offset, limit),
            cancellationToken);
        Response.Headers["X-Total-Count"] = result.Total.ToString(CultureInfo.InvariantCulture);
        return Ok(result.Items);
    }

    [HttpPost]
    [Consumes("application/json")]
    public async Task<IActionResult> Create([FromBody] JsonElement body, CancellationToken cancellationToken)
    {
        var result = await campaigns.CreateAsync(
            ReadSubject(),
            WritableObjectReader.Parse(body),
            cancellationToken);
        return Created($"/api/campaigns/{result.Id}", result);
    }

    [HttpGet("{campaignId:int}")]
    public async Task<ActionResult<CampaignFull>> Get(int campaignId, CancellationToken cancellationToken) =>
        Ok(await campaigns.GetAsync(ReadSubject(), campaignId, cancellationToken));

    [HttpDelete("{campaignId:int}")]
    public async Task<IActionResult> Delete(int campaignId, CancellationToken cancellationToken)
    {
        await deletion.DeleteAsync(ReadSubject(), campaignId, cancellationToken);
        return NoContent();
    }

    [HttpPut("{campaignId:int}")]
    [Consumes("application/json")]
    public async Task<ActionResult<CampaignMetadata>> Put(
        int campaignId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(await campaigns.PutAsync(ReadSubject(), campaignId, WritableObjectReader.Parse(body), cancellationToken));

    [HttpPatch("{campaignId:int}")]
    [Consumes("application/merge-patch+json")]
    public async Task<ActionResult<CampaignMetadata>> Patch(
        int campaignId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(await campaigns.PatchAsync(ReadSubject(), campaignId, WritableObjectReader.Parse(body), cancellationToken));

    [HttpGet("{campaignId:int}/members")]
    public async Task<ActionResult<IReadOnlyList<CampaignMembership>>> ListMembers(
        int campaignId,
        CancellationToken cancellationToken) =>
        Ok(await memberships.ListAsync(ReadSubject(), campaignId, cancellationToken));

    [HttpPut("{campaignId:int}/members/{userId:int}")]
    [Consumes("application/json")]
    public async Task<IActionResult> PutMember(
        int campaignId,
        int userId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken)
    {
        var result = await memberships.PutAsync(
            ReadSubject(),
            campaignId,
            userId,
            WritableObjectReader.Parse(body),
            cancellationToken);
        var member = result.Member!;
        if (result.Created)
            return Created($"/api/campaigns/{campaignId}/members/{userId}", member);
        return Ok(member);
    }

    [HttpDelete("{campaignId:int}/members/{userId:int}")]
    public async Task<IActionResult> DeleteMember(
        int campaignId,
        int userId,
        CancellationToken cancellationToken)
    {
        await memberships.DeleteAsync(ReadSubject(), campaignId, userId, cancellationToken);
        return NoContent();
    }

    [HttpGet("{campaignId:int}/settings")]
    public async Task<ActionResult<CampaignSettings>> GetSettings(
        int campaignId,
        CancellationToken cancellationToken) =>
        Ok(await settings.GetAsync(ReadSubject(), campaignId, cancellationToken));

    [HttpPut("{campaignId:int}/settings")]
    [Consumes("application/json")]
    public async Task<ActionResult<CampaignSettings>> PutSettings(
        int campaignId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(await settings.PutAsync(ReadSubject(), campaignId, WritableObjectReader.Parse(body), cancellationToken));

    [HttpPatch("{campaignId:int}/settings")]
    [Consumes("application/merge-patch+json")]
    public async Task<ActionResult<CampaignSettings>> PatchSettings(
        int campaignId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(await settings.PatchAsync(ReadSubject(), campaignId, WritableObjectReader.Parse(body), cancellationToken));

    private Subject? ReadSubject() => SubjectReader.Parse(Request.Headers["X-Subject"]);
}
