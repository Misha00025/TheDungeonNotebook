using System.Globalization;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Materials;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/{area:regex(^(world|system)$)}/materials")]
public sealed class MaterialsController(MaterialApplicationService materials) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<MaterialResponse>>> List(
        int campaignId,
        [FromRoute] MaterialArea area,
        [FromQuery] string? search,
        [FromQuery] string? sort,
        [FromQuery] string? order,
        [FromQuery] int? offset,
        [FromQuery] int? limit,
        CancellationToken cancellationToken)
    {
        var result = await materials.ListAsync(
            ReadSubject(),
            campaignId,
            area,
            new MaterialListQuery(
                search,
                Request.Query.TryGetValue("typeKey", out var typeKey) ? typeKey.ToString() : null,
                Request.Query.TryGetValue("tag", out var tag) ? tag.ToString() : null,
                sort,
                order,
                offset,
                limit),
            cancellationToken);
        if (offset is not null || limit is not null)
            Response.Headers["X-Total-Count"] = result.Total.ToString(CultureInfo.InvariantCulture);
        return Ok(result.Items.Select(ToResponse).ToArray());
    }

    [HttpPost]
    [Consumes("application/json")]
    public async Task<IActionResult> Create(
        int campaignId,
        [FromRoute] MaterialArea area,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken)
    {
        var material = await materials.CreateAsync(
            ReadSubject(),
            campaignId,
            area,
            WritableObjectReader.Parse(body),
            cancellationToken);
        return Created(
            $"/api/campaigns/{campaignId}/{AreaPath(area)}/materials/{material.Id:D}",
            ToResponse(material));
    }

    [HttpGet("settings")]
    public async Task<IActionResult> GetSettings(
        int campaignId,
        [FromRoute] MaterialArea area,
        CancellationToken cancellationToken) =>
        Ok(await materials.GetSettingsAsync(ReadSubject(), campaignId, area, cancellationToken));

    [HttpPut("settings")]
    [Consumes("application/json")]
    public async Task<IActionResult> PutSettings(
        int campaignId,
        [FromRoute] MaterialArea area,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(await materials.PutSettingsAsync(
            ReadSubject(), campaignId, area, WritableObjectReader.Parse(body), cancellationToken));

    [HttpPatch("settings")]
    [Consumes("application/merge-patch+json")]
    public async Task<IActionResult> PatchSettings(
        int campaignId,
        [FromRoute] MaterialArea area,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(await materials.PatchSettingsAsync(
            ReadSubject(), campaignId, area, WritableObjectReader.Parse(body), cancellationToken));

    [HttpGet("{materialId:guid}")]
    public async Task<ActionResult<MaterialResponse>> Get(
        int campaignId,
        [FromRoute] MaterialArea area,
        Guid materialId,
        CancellationToken cancellationToken) =>
        Ok(ToResponse(await materials.GetAsync(ReadSubject(), campaignId, area, materialId, cancellationToken)));

    [HttpPut("{materialId:guid}")]
    [Consumes("application/json")]
    public async Task<ActionResult<MaterialResponse>> Put(
        int campaignId,
        [FromRoute] MaterialArea area,
        Guid materialId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(ToResponse(await materials.PutAsync(
            ReadSubject(),
            campaignId,
            area,
            materialId,
            WritableObjectReader.Parse(body),
            cancellationToken)));

    [HttpPatch("{materialId:guid}")]
    [Consumes("application/merge-patch+json")]
    public async Task<ActionResult<MaterialResponse>> Patch(
        int campaignId,
        [FromRoute] MaterialArea area,
        Guid materialId,
        [FromBody] JsonElement body,
        CancellationToken cancellationToken) =>
        Ok(ToResponse(await materials.PatchAsync(
            ReadSubject(),
            campaignId,
            area,
            materialId,
            WritableObjectReader.Parse(body),
            cancellationToken)));

    [HttpDelete("{materialId:guid}")]
    public async Task<IActionResult> Delete(
        int campaignId,
        [FromRoute] MaterialArea area,
        Guid materialId,
        CancellationToken cancellationToken)
    {
        await materials.DeleteAsync(ReadSubject(), campaignId, area, materialId, cancellationToken);
        return NoContent();
    }

    [HttpGet("{materialId:guid}/content")]
    public Task<IActionResult> GetContent(
        int campaignId,
        [FromRoute] MaterialArea area,
        Guid materialId,
        CancellationToken cancellationToken) =>
        GetDocument(campaignId, area, materialId, MaterialDocument.Content, cancellationToken);

    [HttpPut("{materialId:guid}/content")]
    [Consumes("text/markdown")]
    public Task<IActionResult> PutContent(
        int campaignId,
        [FromRoute] MaterialArea area,
        Guid materialId,
        CancellationToken cancellationToken) =>
        PutDocument(campaignId, area, materialId, MaterialDocument.Content, cancellationToken);

    [HttpGet("{materialId:guid}/secrets")]
    public Task<IActionResult> GetSecrets(
        int campaignId,
        [FromRoute] MaterialArea area,
        Guid materialId,
        CancellationToken cancellationToken) =>
        GetDocument(campaignId, area, materialId, MaterialDocument.Secrets, cancellationToken);

    [HttpPut("{materialId:guid}/secrets")]
    [Consumes("text/markdown")]
    public Task<IActionResult> PutSecrets(
        int campaignId,
        [FromRoute] MaterialArea area,
        Guid materialId,
        CancellationToken cancellationToken) =>
        PutDocument(campaignId, area, materialId, MaterialDocument.Secrets, cancellationToken);

    private async Task<IActionResult> GetDocument(
        int campaignId,
        MaterialArea area,
        Guid materialId,
        MaterialDocument document,
        CancellationToken cancellationToken) =>
        File(
            await materials.GetDocumentAsync(
                ReadSubject(), campaignId, area, materialId, document, cancellationToken),
            "text/markdown; charset=utf-8");

    private async Task<IActionResult> PutDocument(
        int campaignId,
        MaterialArea area,
        Guid materialId,
        MaterialDocument document,
        CancellationToken cancellationToken)
    {
        ValidateMarkdownContentType();
        await using var buffer = new MemoryStream();
        await Request.Body.CopyToAsync(buffer, cancellationToken);
        await materials.PutDocumentAsync(
            ReadSubject(), campaignId, area, materialId, document, buffer.ToArray(), cancellationToken);
        return NoContent();
    }

    private Subject? ReadSubject() => SubjectReader.Parse(Request.Headers["X-Subject"]);

    private void ValidateMarkdownContentType()
    {
        if (!MediaTypeHeaderValue.TryParse(Request.ContentType, out var contentType) ||
            !string.Equals(contentType.MediaType, "text/markdown", StringComparison.OrdinalIgnoreCase) ||
            !string.IsNullOrWhiteSpace(contentType.CharSet) &&
            !string.Equals(contentType.CharSet.Trim('"'), "utf-8", StringComparison.OrdinalIgnoreCase))
            throw new CampaignApiInputException("invalid_request", "The request must use UTF-8 text/markdown.");
    }

    private static string AreaPath(MaterialArea area) =>
        area switch
        {
            MaterialArea.World => "world",
            MaterialArea.System => "system",
            _ => throw new ArgumentOutOfRangeException(nameof(area))
        };

    private static MaterialResponse ToResponse(Material material) =>
        new(
            material.Id,
            material.CampaignId,
            material.Title,
            material.Description,
            material.TypeKey,
            material.Tags,
            material.IsPublic);

    public sealed record MaterialResponse(
        Guid Id,
        int CampaignId,
        string Title,
        string Description,
        string? TypeKey,
        IReadOnlyList<string> Tags,
        bool IsPublic);
}
