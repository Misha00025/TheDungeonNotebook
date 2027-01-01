using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Characters;

public sealed class CharacterCreation
{
    private readonly ICampaignAccess campaigns;
    private readonly ICharacterStore characters;
    private readonly ICharacterSettingsStore settingsStore;
    private readonly ScopedSettings<CharacterSettings> settings;

    public CharacterCreation(
        ICampaignAccess campaigns,
        ICharacterSettingsStore settingsStore,
        CharacterSettings defaults,
        ICharacterStore characters)
    {
        if (!Enum.IsDefined(defaults.DefaultImportance))
            throw new ArgumentOutOfRangeException(nameof(defaults));
        this.campaigns = campaigns;
        this.characters = characters;
        this.settingsStore = settingsStore;
        settings = new ScopedSettings<CharacterSettings>(
            campaigns,
            settingsStore.GetCharacterSettingsAsync,
            () => defaults);
    }

    internal ScopedSettings<CharacterSettings> Settings => settings;

    internal async Task<CharacterSettings> SaveSettingsAsync(
        int campaignId, CharacterSettings value, CancellationToken ct)
    {
        await settingsStore.SetCharacterSettingsAsync(campaignId, value, ct);
        return value;
    }

    public async Task<CharacterMetadata> PrepareAsync(
        Subject? subject, int campaignId, CharacterCreate request, Guid? serverId, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        await NamedResourceRules.RequireAdminAsync(campaigns, subject, campaignId, ct);
        ValidateInput(request.Name, request.Importance);
        var effectiveImportance = request.Importance ??
            (await settings.GetEffectiveAsync(campaignId, ct)).DefaultImportance;
        var id = serverId ?? Guid.NewGuid();
        if (id == Guid.Empty)
            throw Invalid("A non-empty server ID is required.");
        return new CharacterMetadata
        {
            Id = id,
            CampaignId = campaignId,
            Name = request.Name!,
            Description = request.Description ?? string.Empty,
            Importance = effectiveImportance
        };
    }

    public CharacterFull Add(CharacterMetadata metadata, CharacterData initial)
    {
        characters.Add(metadata);
        return new CharacterFull(metadata, new CharacterPermissions(true, true), initial);
    }

    public static void ValidateInput(string? name, Importance? importance)
    {
        NamedResourceRules.RequireName(name);
        if (importance is { } value && !Enum.IsDefined(value))
            throw Invalid("importance is unknown.");
    }

    private static ApplicationFailureException Invalid(string message) =>
        new(ApplicationFailureCategory.InvalidInput, "invalid_request", message);
}
