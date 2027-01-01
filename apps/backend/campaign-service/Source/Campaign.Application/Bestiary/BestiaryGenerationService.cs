using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Bestiary;

public sealed class BestiaryGenerationService(
    ICampaignAccess campaigns,
    ICreatureAccess creatures,
    CharacterCreation characterCreation,
    IGenerationReceipts receipts,
    IBestiaryGenerationStore generationStore,
    IGenerationInventory inventory,
    ITemplateReader templates,
    ISheetDataStore sheetData,
    IMarkdownFiles markdown,
    ICharacterCleanup cleanup)
{
    public async Task<CharacterFull> CreateAsync(
        Subject? subject, int campaignId, GenerateCharacter request, Guid? requestId, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        await NamedResourceRules.RequireAdminAsync(campaigns, subject, campaignId, ct);
        CharacterCreation.ValidateInput(request.Name, request.Importance);
        if (request.CreatureId == Guid.Empty || requestId == Guid.Empty)
            throw NamedResourceRules.Invalid("creatureId and requestId must be non-empty UUIDs.");

        if (requestId is { } knownRequestId)
            return await receipts.ExecuteAsync(subject!, campaignId, request, knownRequestId,
                (serverId, ensureLease, token) =>
                    PublishAsync(subject, campaignId, request, serverId, ensureLease, token),
                ct);

        var characterId = Guid.NewGuid();
        try
        {
            return await PublishAsync(subject, campaignId, request, characterId,
                static token =>
                {
                    token.ThrowIfCancellationRequested();
                    return Task.CompletedTask;
                },
                ct);
        }
        catch (CampaignStoreException exception) when (exception.WriteOutcomeUnknown)
        {
            throw new GenerationOutcomeUnknownException(characterId);
        }
    }

    private async Task<CharacterFull> PublishAsync(
        Subject? subject,
        int campaignId,
        GenerateCharacter request,
        Guid serverId,
        Func<CancellationToken, Task> ensureLease,
        CancellationToken ct)
    {
        var dataInserted = false;
        var pagePublished = false;
        var itemContentIds = new List<Guid>();
        var skillContentIds = new List<Guid>();
        try
        {
            return await generationStore.WithGenerationLockAsync(
                campaignId,
                request.CreatureId,
                async token =>
                {
                    var creature = await creatures.RequireAsync(subject, campaignId, request.CreatureId, token);
                    var metadata = await characterCreation.PrepareAsync(
                        subject,
                        campaignId,
                        new CharacterCreate(request.Name, creature.Description, request.Importance),
                        serverId,
                        token);
                    var template = await templates.GetTemplateAsync(campaignId, token);
                    var creatureData = await sheetData.GetCreatureAsync(request.CreatureId, token);
                    var page = await markdown.ReadAsync(
                        new MarkdownPage(campaignId, request.CreatureId, MarkdownOwner.Creature), token);
                    var choices = await inventory.ReadChoicesAsync(campaignId, request.CreatureId, token);
                    var resolution = BestiaryGenerationResolver.Resolve(
                        template, creatureData, choices.Items, choices.Skills, Random.Shared);
                    var content = await inventory.PrepareAndRegisterAsync(
                        subject, campaignId, serverId, resolution.Items, resolution.Skills, token);

                    if (resolution.Data.BaseValues.Length > 0)
                    {
                        await ensureLease(token);
                        await sheetData.InsertCharacterAsync(serverId, resolution.Data, token);
                        dataInserted = true;
                    }

                    using var stagedPage = page.Length == 0
                        ? null
                        : await PreparePageAsync(campaignId, serverId, page, ensureLease, token);
                    if (stagedPage is not null)
                    {
                        await ensureLease(token);
                        stagedPage.Publish(overwrite: false);
                        pagePublished = true;
                    }

                    foreach (var id in content.ItemIds)
                    {
                        await ensureLease(token);
                        await inventory.CreateItemLocalContentAsync(campaignId, id, token);
                        itemContentIds.Add(id);
                    }
                    foreach (var id in content.SkillIds)
                    {
                        await ensureLease(token);
                        await inventory.CreateSkillLocalContentAsync(campaignId, id, token);
                        skillContentIds.Add(id);
                    }

                    await ensureLease(token);
                    return characterCreation.Add(metadata, resolution.Data);
                },
                ensureLease,
                ct);
        }
        catch (Exception exception) when (exception is not CampaignStoreException { WriteOutcomeUnknown: true })
        {
            if (dataInserted)
                await TryCleanupAsync(token => cleanup.DeleteCharacterDataAsync(serverId, token));
            if (pagePublished)
                await TryCleanupAsync(token => cleanup.DeleteCharacterPageAsync(campaignId, serverId, token));
            if (itemContentIds.Count > 0)
                await TryCleanupAsync(token => cleanup.DeleteItemContentsAsync(campaignId, itemContentIds, token));
            if (skillContentIds.Count > 0)
                await TryCleanupAsync(token => cleanup.DeleteSkillContentsAsync(campaignId, skillContentIds, token));
            throw;
        }
    }

    private async Task<IMarkdownStage> PreparePageAsync(
        int campaignId,
        Guid characterId,
        byte[] content,
        Func<CancellationToken, Task> ensureLease,
        CancellationToken ct)
    {
        await ensureLease(ct);
        return await markdown.PrepareAsync(
            new MarkdownPage(campaignId, characterId, MarkdownOwner.Character), content, ct);
    }

    private static async Task TryCleanupAsync(Func<CancellationToken, Task> cleanup)
    {
        try { await cleanup(CancellationToken.None); }
        catch (Exception) { }
    }
}
