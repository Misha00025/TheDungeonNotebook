using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Catalog;

namespace Tdn.Campaigns.Http;

[ApiController]
[Route("api/campaigns/{campaignId:int}/characters/{characterId:guid}/commands")]
public sealed class CharacterCommandsController(CharacterCatalogService<SkillCatalog> skills) : ControllerBase
{
    [HttpPost]
    public async Task<ActionResult<SetSkillActiveResponse>> Execute(
        int campaignId,
        Guid characterId,
        [FromBody] SetSkillActiveRequest request,
        CancellationToken ct) =>
        Ok(await skills.SetSkillActiveAsync(ReadSubject(), campaignId, characterId, request, ct));

    private Subject? ReadSubject() => SubjectReader.Parse(Request.Headers["X-Subject"].FirstOrDefault());
}
