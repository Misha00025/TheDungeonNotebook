using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Computation;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/system/formulas")]
public sealed class FormulasController(FormulaService formulas) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<FormulaMetadataDto>>> List(int campaignId, CancellationToken cancellationToken) =>
        Ok(await formulas.ListAsync(ReadSubject(), campaignId, cancellationToken));

    [HttpPost]
    public async Task<IActionResult> Create(int campaignId, [FromBody] FormulaCreateRequest request, CancellationToken cancellationToken)
    {
        var result = await formulas.CreateAsync(ReadSubject(), campaignId, request, cancellationToken);
        return Created($"/api/campaigns/{campaignId}/system/formulas/{result.Id}", result);
    }

    [HttpGet("creation/{requestId:guid}")]
    public async Task<ActionResult<FormulaCreationStatusDto>> CreationStatus(int campaignId, Guid requestId, CancellationToken cancellationToken) =>
        Ok(await formulas.GetCreationStatusAsync(ReadSubject(), campaignId, requestId, cancellationToken));

    [HttpGet("{formulaId:guid}")]
    public async Task<ActionResult<FormulaMetadataDto>> Get(int campaignId, Guid formulaId, CancellationToken cancellationToken) =>
        Ok(await formulas.GetAsync(ReadSubject(), campaignId, formulaId, cancellationToken));

    [HttpPut("{formulaId:guid}")]
    public async Task<ActionResult<FormulaMetadataDto>> Rename(int campaignId, Guid formulaId, [FromBody] FormulaMetadataUpdateRequest request, CancellationToken cancellationToken) =>
        Ok(await formulas.RenameAsync(ReadSubject(), campaignId, formulaId, request, cancellationToken));

    [HttpDelete("{formulaId:guid}")]
    public async Task<IActionResult> Delete(int campaignId, Guid formulaId,
        [FromQuery, System.ComponentModel.DataAnnotations.Required, System.ComponentModel.DataAnnotations.Range(1, long.MaxValue)] long? expectedRevision,
        CancellationToken cancellationToken)
    {
        await formulas.DeleteAsync(ReadSubject(), campaignId, formulaId, expectedRevision!.Value, cancellationToken);
        return NoContent();
    }

    [HttpGet("{formulaId:guid}/content")]
    public async Task<ActionResult<FormulaContentEnvelope>> Content(int campaignId, Guid formulaId, CancellationToken cancellationToken) =>
        Ok(await formulas.GetContentAsync(ReadSubject(), campaignId, formulaId, cancellationToken));

    [HttpPut("{formulaId:guid}/content")]
    public async Task<ActionResult<FormulaContentEnvelope>> UpdateContent(int campaignId, Guid formulaId, [FromBody] FormulaContentUpdateRequest request, CancellationToken cancellationToken) =>
        Ok(await formulas.UpdateContentAsync(ReadSubject(), campaignId, formulaId, request, cancellationToken));

    private Subject? ReadSubject() => SubjectReader.Parse(Request.Headers["X-Subject"].FirstOrDefault());
}
