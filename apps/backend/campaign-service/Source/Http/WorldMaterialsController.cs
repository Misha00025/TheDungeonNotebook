using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.WorldContent;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/world/{kind}")]
public sealed class WorldMaterialsController(WorldMaterialService materials) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<WorldMaterialDto>>> List(int campaignId, string kind, [FromQuery] string? search, CancellationToken ct) => Ok(await materials.ListAsync(ReadSubject(), campaignId, kind, search, ct));

    [HttpPost]
    public async Task<IActionResult> Create(int campaignId, string kind, [FromBody] WorldMaterialCreateRequest request, CancellationToken ct)
    {
        var result = await materials.CreateAsync(ReadSubject(), campaignId, kind, request, ct);
        return Created($"/api/campaigns/{campaignId}/world/{kind}/{result.Material.Id}", result);
    }

    [HttpGet("creation/{requestId:guid}")]
    public async Task<ActionResult<WorldMaterialCreationStatusDto>> CreationStatus(int campaignId, string kind, Guid requestId, CancellationToken ct) =>
        Ok(await materials.GetCreationStatusAsync(ReadSubject(), campaignId, "world", kind, requestId, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<WorldMaterialDto>> Get(int campaignId, string kind, Guid id, CancellationToken ct) => Ok(await materials.GetAsync(ReadSubject(), campaignId, kind, id, ct));

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<WorldMaterialDto>> Update(int campaignId, string kind, Guid id, [FromBody] WorldMaterialUpdateRequest request, CancellationToken ct) => Ok(await materials.UpdateAsync(ReadSubject(), campaignId, kind, id, request, ct));

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(int campaignId, string kind, Guid id, [FromQuery] long expectedRevision, CancellationToken ct)
    {
        await materials.DeleteAsync(ReadSubject(), campaignId, kind, id, expectedRevision, ct);
        return NoContent();
    }

    [HttpGet("{id:guid}/body")]
    public async Task<ActionResult<WorldMaterialBodyDto>> GetBody(int campaignId, string kind, Guid id, CancellationToken ct) => Ok(await materials.GetBodyAsync(ReadSubject(), campaignId, kind, id, ct));

    [HttpPut("{id:guid}/body")]
    public async Task<ActionResult<WorldMaterialBodyDto>> UpdateBody(int campaignId, string kind, Guid id, [FromBody] WorldMaterialBodyUpdateRequest request, CancellationToken ct) => Ok(await materials.UpdateBodyAsync(ReadSubject(), campaignId, kind, id, request, ct));

    [HttpGet("{id:guid}/secrets")]
    public async Task<ActionResult<WorldMaterialSecretDto>> GetSecret(int campaignId, string kind, Guid id, CancellationToken ct) => Ok(await materials.GetSecretAsync(ReadSubject(), campaignId, kind, id, ct));

    [HttpPut("{id:guid}/secrets")]
    public async Task<ActionResult<WorldMaterialBodyDto>> UpdateSecret(int campaignId, string kind, Guid id, [FromBody] WorldMaterialSecretUpdateRequest request, CancellationToken ct) => Ok(await materials.UpdateSecretAsync(ReadSubject(), campaignId, kind, id, request, ct));

    [HttpDelete("{id:guid}/secrets")]
    public async Task<IActionResult> DeleteSecret(int campaignId, string kind, Guid id, [FromQuery] string? expectedVersion, CancellationToken ct)
    {
        await materials.DeleteSecretAsync(ReadSubject(), campaignId, kind, id, expectedVersion, ct);
        return NoContent();
    }

    private Subject? ReadSubject() => SubjectReader.Parse(Request.Headers["X-Subject"].FirstOrDefault());
}
