namespace Tdn.Campaigns.Campaigns;

public sealed class CampaignMember
{
    public int CampaignId { get; set; }
    public int UserId { get; set; }
    public bool IsAdmin { get; set; }

    public static bool WouldRemoveLastAdministrator(
        bool targetExists,
        bool targetIsAdmin,
        bool remainsAdmin,
        int administratorCount) =>
        targetExists && targetIsAdmin && !remainsAdmin && administratorCount == 1;
}
