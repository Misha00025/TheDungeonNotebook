using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Catalog;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/catalog/skills")]
public sealed class SkillCatalogController(CatalogService<SkillCatalog> catalog) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<CatalogEntryDto>>> List(int campaignId, CancellationToken ct) => Ok(await catalog.ListAsync(ReadSubject(), campaignId, ct));
    [HttpPost]
    public async Task<IActionResult> Create(int campaignId, [FromBody] CatalogCreateRequest request, CancellationToken ct)
    {
        var result = await catalog.CreateAsync(ReadSubject(), campaignId, request, ct);
        return Created($"/api/campaigns/{campaignId}/catalog/skills/{result.Entry.Id}", result);
    }

    [HttpGet("creation/{requestId:guid}")]
    public async Task<ActionResult<CatalogCreationStatusDto>> CreationStatus(int campaignId, Guid requestId, CancellationToken ct) =>
        Ok(await catalog.GetCreationStatusAsync(ReadSubject(), campaignId, requestId, ct));

    [HttpGet("{entryId:guid}")]
    public async Task<ActionResult<CatalogEntryDto>> Get(int campaignId, Guid entryId, CancellationToken ct) => Ok(await catalog.GetAsync(ReadSubject(), campaignId, entryId, ct));
    [HttpPut("{entryId:guid}")]
    public async Task<ActionResult<CatalogEntryDto>> Update(int campaignId, Guid entryId, [FromBody] CatalogMetadataUpdateRequest request, CancellationToken ct) => Ok(await catalog.UpdateMetadataAsync(ReadSubject(), campaignId, entryId, request, ct));
    [HttpDelete("{entryId:guid}")]
    public async Task<IActionResult> Delete(int campaignId, Guid entryId,
        [FromQuery, System.ComponentModel.DataAnnotations.Required, System.ComponentModel.DataAnnotations.Range(1, long.MaxValue)] long? expectedRevision,
        CancellationToken ct)
    {
        await catalog.DeleteAsync(ReadSubject(), campaignId, entryId, expectedRevision!.Value, ct);
        return NoContent();
    }
    [HttpGet("{entryId:guid}/content")]
    public async Task<ActionResult<CatalogContentEnvelope>> GetContent(int campaignId, Guid entryId, CancellationToken ct) => Ok(await catalog.GetContentAsync(ReadSubject(), campaignId, entryId, ct));
    [HttpPut("{entryId:guid}/content")]
    public async Task<ActionResult<CatalogContentEnvelope>> UpdateContent(int campaignId, Guid entryId, [FromBody] CatalogContentUpdateRequest request, CancellationToken ct) => Ok(await catalog.UpdateContentAsync(ReadSubject(), campaignId, entryId, request, ct));
    private Subject? ReadSubject() => SubjectReader.Parse(Request.Headers["X-Subject"].FirstOrDefault());
}
