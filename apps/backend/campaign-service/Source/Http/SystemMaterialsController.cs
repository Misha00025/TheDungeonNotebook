using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.WorldContent;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/system/materials/rules")]
public sealed class SystemMaterialsController(WorldMaterialService materials) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<WorldMaterialDto>>> List(int campaignId, [FromQuery] string? search, CancellationToken ct) =>
        Ok(await materials.ListAsync(ReadSubject(), campaignId, "system", "rules", search, ct));

    [HttpPost]
    public async Task<IActionResult> Create(int campaignId, [FromBody] WorldMaterialCreateRequest request, CancellationToken ct)
    {
        var result = await materials.CreateAsync(ReadSubject(), campaignId, "system", "rules", request, ct);
        return Created($"/api/campaigns/{campaignId}/system/materials/rules/{result.Material.Id}", result);
    }

    [HttpGet("creation/{requestId:guid}")]
    public async Task<ActionResult<WorldMaterialCreationStatusDto>> CreationStatus(int campaignId, Guid requestId, CancellationToken ct) =>
        Ok(await materials.GetCreationStatusAsync(ReadSubject(), campaignId, "system", "rules", requestId, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<WorldMaterialDto>> Get(int campaignId, Guid id, CancellationToken ct) =>
        Ok(await materials.GetAsync(ReadSubject(), campaignId, "system", "rules", id, ct));

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<WorldMaterialDto>> Update(int campaignId, Guid id, [FromBody] WorldMaterialUpdateRequest request, CancellationToken ct) =>
        Ok(await materials.UpdateAsync(ReadSubject(), campaignId, "system", "rules", id, request, ct));

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(int campaignId, Guid id, [FromQuery] long expectedRevision, CancellationToken ct)
    {
        await materials.DeleteAsync(ReadSubject(), campaignId, "system", "rules", id, expectedRevision, ct);
        return NoContent();
    }

    [HttpGet("{id:guid}/body")]
    public async Task<ActionResult<WorldMaterialBodyDto>> GetBody(int campaignId, Guid id, CancellationToken ct) =>
        Ok(await materials.GetBodyAsync(ReadSubject(), campaignId, "system", "rules", id, ct));

    [HttpPut("{id:guid}/body")]
    public async Task<ActionResult<WorldMaterialBodyDto>> UpdateBody(int campaignId, Guid id, [FromBody] WorldMaterialBodyUpdateRequest request, CancellationToken ct) =>
        Ok(await materials.UpdateBodyAsync(ReadSubject(), campaignId, "system", "rules", id, request, ct));

    [HttpGet("{id:guid}/secrets")]
    public async Task<ActionResult<WorldMaterialSecretDto>> GetSecret(int campaignId, Guid id, CancellationToken ct) =>
        Ok(await materials.GetSecretAsync(ReadSubject(), campaignId, "system", "rules", id, ct));

    [HttpPut("{id:guid}/secrets")]
    public async Task<ActionResult<WorldMaterialBodyDto>> UpdateSecret(int campaignId, Guid id, [FromBody] WorldMaterialSecretUpdateRequest request, CancellationToken ct) =>
        Ok(await materials.UpdateSecretAsync(ReadSubject(), campaignId, "system", "rules", id, request, ct));

    [HttpDelete("{id:guid}/secrets")]
    public async Task<IActionResult> DeleteSecret(int campaignId, Guid id, [FromQuery] string? expectedVersion, CancellationToken ct)
    {
        await materials.DeleteSecretAsync(ReadSubject(), campaignId, "system", "rules", id, expectedVersion, ct);
        return NoContent();
    }

    private Subject? ReadSubject() => SubjectReader.Parse(Request.Headers["X-Subject"].FirstOrDefault());
}
