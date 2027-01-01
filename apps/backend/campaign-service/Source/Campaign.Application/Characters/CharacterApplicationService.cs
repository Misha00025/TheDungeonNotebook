using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Characters;

public sealed class CharacterApplicationService
{
    private readonly ICampaignAccess campaigns;
    private readonly ICharacterAccess access;
    private readonly ICharacterStore characters;
    private readonly ITemplateReader templates;
    private readonly ISheetDataStore data;
    private readonly ICharacterCleanup cleanup;
    private readonly CharacterCreation creation;

    public CharacterApplicationService(
        ICampaignAccess campaigns,
        ICharacterAccess access,
        ICharacterStore characters,
        ITemplateReader templates,
        ISheetDataStore data,
        ICharacterCleanup cleanup,
        CharacterCreation creation)
    {
        this.campaigns = campaigns;
        this.access = access;
        this.characters = characters;
        this.templates = templates;
        this.data = data;
        this.cleanup = cleanup;
        this.creation = creation;
    }

    public async Task<NamedListPage<CharacterMetadata>> ListAsync(
        Subject? subject, int campaignId, NamedListQuery query, Importance? importance, CancellationToken ct)
    {
        var campaign = await campaigns.GetAccessAsync(subject, campaignId, ct);
        if (importance is { } selected && !Enum.IsDefined(selected)) throw Invalid("importance is unknown.");
        var filter = NamedListSelection.Normalize(query);
        return await characters.ListAsync(campaignId, campaign.IsAdmin ? null : campaign.Subject.Id, importance, filter, ct);
    }

    public async Task<CharacterFull> GetAsync(Subject? subject, int campaignId, Guid characterId, CancellationToken ct)
    {
        var character = await access.RequireAsync(subject, campaignId, characterId, false, ct);
        return await FullAsync(character, ct);
    }

    public Task<CharacterFull> CreateAsync(
        Subject? subject, int campaignId, CharacterCreate request, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        return characters.WithCampaignGuardAsync(campaignId, async token =>
        {
            var metadata = await creation.PrepareAsync(subject, campaignId, request, null, token);
            return creation.Add(metadata, CharacterData.Empty);
        }, ct);
    }

    public async Task<CharacterMetadata> PutAsync(Subject? subject, int campaignId, Guid characterId, CharacterUpdate request, CancellationToken ct)
        => await ChangeAsync(subject, campaignId, characterId, request, replace: true, ct);

    public Task<CharacterMetadata> PatchAsync(
        Subject? subject, int campaignId, Guid characterId, CharacterUpdate request, CancellationToken ct) =>
        ChangeAsync(subject, campaignId, characterId, request, replace: false, ct);

    private async Task<CharacterMetadata> ChangeAsync(
        Subject? subject, int campaignId, Guid characterId, CharacterUpdate request, bool replace, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        return await characters.WithCharacterLockAsync(campaignId, characterId, false, async token =>
        {
            var current = (await access.RequireAsync(subject, campaignId, characterId, true, token)).Metadata;
            if (replace || request.Name is not null) NamedResourceRules.RequireName(request.Name);
            if (replace && (request.Description is null || request.Importance is null ||
                            !Enum.IsDefined(request.Importance.Value)))
                throw Invalid("name, description and importance are required.");
            if (request.Importance is { } importance && !Enum.IsDefined(importance))
                throw Invalid("importance is unknown.");
            if (request.Name is not null) current.Name = request.Name;
            if (request.Description is not null) current.Description = request.Description;
            if (request.Importance is { } selected) current.Importance = selected;
            return current;
        }, ct);
    }

    public Task<CharacterSettings> GetSettingsAsync(Subject? subject, int campaignId, CancellationToken ct) =>
        creation.Settings.GetAsync(subject, campaignId, ct);

    public Task<CharacterSettings> PutSettingsAsync(
        Subject? subject, int campaignId, Importance? defaultImportance, CancellationToken ct) =>
        ChangeSettingsAsync(subject, campaignId, defaultImportance, replace: true, ct);

    public Task<CharacterSettings> PatchSettingsAsync(
        Subject? subject, int campaignId, Importance? defaultImportance, CancellationToken ct) =>
        ChangeSettingsAsync(subject, campaignId, defaultImportance, replace: false, ct);

    private Task<CharacterSettings> ChangeSettingsAsync(
        Subject? subject, int campaignId, Importance? defaultImportance, bool replace, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        return characters.WithCampaignGuardAsync(campaignId, token =>
            creation.Settings.ChangeAsync(
                subject,
                campaignId,
                () =>
                {
                    if (replace && defaultImportance is null)
                        throw Invalid("defaultImportance is required.");
                    if (defaultImportance is { } value && !Enum.IsDefined(value))
                        throw Invalid("defaultImportance is unknown.");
                    return defaultImportance is { } importance ? new CharacterSettings(importance) : null;
                },
                (value, saveCt) => creation.SaveSettingsAsync(campaignId, value, saveCt),
                token),
            ct);
    }

    public async Task<IReadOnlyList<CharacterGrant>> ListAssignmentsAsync(
        Subject? subject, int campaignId, Guid characterId, CancellationToken ct)
    {
        await RequireAdminAndCharacterAsync(subject, campaignId, characterId, ct);
        return await characters.ListAssignmentsAsync(campaignId, characterId, ct);
    }

    public async Task<CharacterAssignmentResult> PutAssignmentAsync(
        Subject? subject, int campaignId, Guid characterId, int userId, bool canWrite, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        return await characters.PutAssignmentAsync(
            campaignId, characterId, userId, canWrite,
            token => NamedResourceRules.RequireAdminAsync(campaigns, subject, campaignId, token), ct);
    }

    public async Task DeleteAssignmentAsync(
        Subject? subject, int campaignId, Guid characterId, int userId, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        await characters.DeleteAssignmentAsync(
            campaignId, characterId, userId,
            token => NamedResourceRules.RequireAdminAsync(campaigns, subject, campaignId, token), ct);
    }

    public async Task DeleteAsync(Subject? subject, int campaignId, Guid characterId, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        var deleted = await characters.DeleteCharacterAsync(
            campaignId, characterId,
            token => NamedResourceRules.RequireAdminAsync(campaigns, subject, campaignId, token), ct);
        await PostCommitCleanup.TryAsync(token => cleanup.DeleteCharacterDataAsync(deleted.CharacterId, token));
        await PostCommitCleanup.TryAsync(token => cleanup.DeleteCharacterPageAsync(campaignId, deleted.CharacterId, token));
        await PostCommitCleanup.TryAsync(token => cleanup.DeleteItemContentsAsync(campaignId, deleted.ItemIds, token));
        await PostCommitCleanup.TryAsync(token => cleanup.DeleteSkillContentsAsync(campaignId, deleted.SkillIds, token));
    }

    private async Task<CharacterFull> FullAsync(CharacterAccess character, CancellationToken ct)
    {
        var template = await templates.GetTemplateAsync(character.Metadata.CampaignId, ct);
        var stored = await data.GetCharacterAsync(character.Metadata.Id, ct);
        return new CharacterFull(
            character.Metadata,
            new CharacterPermissions(character.CanWrite, character.CanManageAccess),
            new CharacterData(SheetFields.GetApplicableValues(template, stored)));
    }

    private async Task RequireAdminAndCharacterAsync(Subject? subject, int campaignId, Guid characterId, CancellationToken ct)
    {
        await NamedResourceRules.RequireAdminAsync(campaigns, subject, campaignId, ct);
        if (await characters.GetAsync(campaignId, characterId, ct) is null) throw NotFound();
    }

    private static ApplicationFailureException NotFound() =>
        new(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");

    private static ApplicationFailureException Invalid(string message) =>
        new(ApplicationFailureCategory.InvalidInput, "invalid_request", message);
}
