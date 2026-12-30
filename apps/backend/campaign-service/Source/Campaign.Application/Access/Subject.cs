namespace Tdn.Campaigns.Access;

public enum SubjectType
{
    User = 0,
    Group = 1,
    Admin = 2
}

public sealed record Subject(SubjectType Type, int Id, int? CampaignId = null);
