using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Bestiary;

public sealed class CreatureApplicationService(
    ICampaignAccess campaigns,
    ICreatureAccess access,
    ICreatureStore creatures,
    ISheetDataStore data,
    IMarkdownFiles markdown,
    ICreatureGroupCleanup groups)
{
    public async Task<NamedListPage<BestiaryCreature>> ListAsync(
        Subject? subject, int campaignId, NamedListQuery query, CancellationToken ct)
    {
        await NamedResourceRules.RequireAdminAsync(campaigns, subject, campaignId, ct);
        return await creatures.ListAsync(campaignId, NamedListSelection.Normalize(query), ct);
    }

    public async Task<CreatureFull> GetAsync(Subject? subject, int campaignId, Guid creatureId, CancellationToken ct)
    {
        var metadata = await access.RequireAsync(subject, campaignId, creatureId, ct);
        return new CreatureFull(metadata, await data.GetCreatureAsync(creatureId, ct));
    }

    public async Task<CreatureFull> CreateAsync(Subject? subject, int campaignId, CreatureCreate request, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        return await creatures.WithCampaignGuardAsync(campaignId, async token =>
        {
            await NamedResourceRules.RequireAdminAsync(campaigns, subject, campaignId, token);
            NamedResourceRules.RequireName(request.Name);
            var metadata = new BestiaryCreature
            {
                Id = Guid.NewGuid(),
                CampaignId = campaignId,
                Name = request.Name!,
                Description = request.Description ?? string.Empty
            };
            creatures.Add(metadata);
            return new CreatureFull(metadata, CreatureData.Empty);
        }, ct);
    }

    public async Task<BestiaryCreature> PutAsync(
        Subject? subject, int campaignId, Guid creatureId, CreatureUpdate request, CancellationToken ct)
        => await ChangeAsync(subject, campaignId, creatureId, request, replace: true, ct);

    public Task<BestiaryCreature> PatchAsync(
        Subject? subject, int campaignId, Guid creatureId, CreatureUpdate request, CancellationToken ct) =>
        ChangeAsync(subject, campaignId, creatureId, request, replace: false, ct);

    private async Task<BestiaryCreature> ChangeAsync(
        Subject? subject, int campaignId, Guid creatureId, CreatureUpdate request, bool replace, CancellationToken ct)
    {
        await NamedResourceRules.RequireAdminAsync(campaigns, subject, campaignId, ct);
        return await creatures.WithCreatureLockAsync(campaignId, creatureId, false, async token =>
        {
            var metadata = await access.RequireAsync(subject, campaignId, creatureId, token);
            NamedResourceRules.RequireNameDescriptionChange(request.Name, request.Description, replace);
            if (request.Name is not null) metadata.Name = request.Name;
            if (request.Description is not null) metadata.Description = request.Description;
            return metadata;
        }, ct);
    }

    public async Task DeleteAsync(Subject? subject, int campaignId, Guid creatureId, CancellationToken ct)
    {
        await NamedResourceRules.RequireAdminAsync(campaigns, subject, campaignId, ct);
        await creatures.WithCreatureLockAsync(campaignId, creatureId, false, async token =>
        {
            var metadata = await access.RequireAsync(subject, campaignId, creatureId, token);
            await creatures.DeleteAsync(metadata, token);
            return true;
        }, ct);
        await PostCommitCleanup.TryAsync(token => data.DeleteCreatureAsync(creatureId, token));
        await PostCommitCleanup.TryAsync(token => markdown.DeleteAsync(new MarkdownPage(campaignId, creatureId, MarkdownOwner.Creature), token));
        await PostCommitCleanup.TryAsync(token => groups.DeleteItemGroupsAsync(campaignId, creatureId, token));
        await PostCommitCleanup.TryAsync(token => groups.DeleteSkillGroupsAsync(campaignId, creatureId, token));
    }

}
