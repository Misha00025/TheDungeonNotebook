using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Catalog;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/catalog/creatures/{creatureId:guid}/{kind:regex(^(items|skills)$)}")]
public sealed class BestiaryCatalogController(
    BestiaryCatalogService<ItemCatalog> items,
    BestiaryCatalogService<SkillCatalog> skills,
    BestiaryGroupService<ItemCatalog> itemGroups,
    BestiaryGroupService<SkillCatalog> skillGroups) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(int campaignId, Guid creatureId, string kind, CancellationToken ct) =>
        Ok(await Catalog(kind).ListAsync(ReadSubject(), campaignId, creatureId, ct));

    [HttpPost]
    public async Task<IActionResult> Add(int campaignId, Guid creatureId, string kind, [FromBody] BestiaryChoiceAddRequest request, CancellationToken ct)
    {
        var (result, created) = await Catalog(kind).AddAsync(ReadSubject(), campaignId, creatureId, request, ct);
        return created ? Created($"/api/campaigns/{campaignId}/catalog/creatures/{creatureId}/{kind}/{result.Entry.Record.Id}", result) : Ok(result);
    }

    [HttpGet("groups/configuration")]
    public async Task<IActionResult> GetGroups(int campaignId, Guid creatureId, string kind, CancellationToken ct) =>
        Ok(await Groups(kind).GetAsync(ReadSubject(), campaignId, creatureId, ct));

    [HttpPut("groups")]
    public async Task<IActionResult> PutGroups(int campaignId, Guid creatureId, string kind, [FromBody] BestiaryGroupsUpdateRequest request, CancellationToken ct) =>
        Ok(await Groups(kind).PutAsync(ReadSubject(), campaignId, creatureId, request, ct));

    [HttpPut("/api/campaigns/{campaignId:int}/catalog/creatures/{creatureId:guid}/items/{entryId:guid}/quantity")]
    public async Task<IActionResult> UpdateQuantity(int campaignId, Guid creatureId, Guid entryId, [FromBody] BestiaryChoiceQuantityRequest request, CancellationToken ct) =>
        Ok(await items.UpdateQuantityAsync(ReadSubject(), campaignId, creatureId, entryId, request, ct));

    [HttpPut("{entryId:guid}/chance")]
    public async Task<IActionResult> UpdateChance(int campaignId, Guid creatureId, string kind, Guid entryId, [FromBody] BestiaryChoiceChanceRequest request, CancellationToken ct) =>
        Ok(await Catalog(kind).UpdateChanceAsync(ReadSubject(), campaignId, creatureId, entryId, request, ct));

    [HttpGet("{entryId:guid}")]
    public async Task<IActionResult> Get(int campaignId, Guid creatureId, string kind, Guid entryId, CancellationToken ct) =>
        Ok(await Catalog(kind).GetAsync(ReadSubject(), campaignId, creatureId, entryId, ct));

    [HttpDelete("{entryId:guid}")]
    public async Task<IActionResult> Delete(int campaignId, Guid creatureId, string kind, Guid entryId, [FromQuery, System.ComponentModel.DataAnnotations.Required, System.ComponentModel.DataAnnotations.Range(1, long.MaxValue)] long? expectedRevision, CancellationToken ct)
    {
        await Catalog(kind).DeleteAsync(ReadSubject(), campaignId, creatureId, entryId, expectedRevision!.Value, ct);
        return NoContent();
    }

    private IBestiaryCatalogOperations Catalog(string kind) => kind switch
    {
        "items" => items,
        "skills" => skills,
        _ => throw new Tdn.Campaigns.Campaigns.DomainException(404, "not_found", "The requested resource was not found.")
    };
    private IBestiaryGroupOperations Groups(string kind) => kind switch
    {
        "items" => itemGroups,
        "skills" => skillGroups,
        _ => throw new Tdn.Campaigns.Campaigns.DomainException(404, "not_found", "The requested resource was not found.")
    };
    private Subject? ReadSubject() => SubjectReader.Parse(Request.Headers["X-Subject"]);
}
