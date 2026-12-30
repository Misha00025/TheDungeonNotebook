namespace Tdn.Campaigns.Characters;

public sealed record CharacterAccessDecision(bool CanRead, bool CanWrite);

public static class CharacterAccessRules
{
    public static CharacterAccessDecision Resolve(
        bool isCampaignAdmin,
        bool characterExists,
        bool? assignmentCanWrite)
    {
        var canRead = characterExists && (isCampaignAdmin || assignmentCanWrite is not null);
        var canWrite = characterExists && (isCampaignAdmin || assignmentCanWrite is true);
        return new CharacterAccessDecision(canRead, canWrite);
    }
}
