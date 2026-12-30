using Tdn.Campaigns.Access;
using Tdn.Campaigns.Common;

namespace Tdn.Campaigns.Campaigns;

public sealed record CampaignMetadata(int Id, string Name);

public sealed record CampaignPermissions(bool CanWrite, bool CanManageAccess);

public sealed record CampaignFull(int Id, string Name, CampaignPermissions Permissions);

public sealed record CampaignListQuery(
    string? Search = null,
    string? Sort = null,
    string? Order = null,
    int? Offset = null,
    int? Limit = null);

public sealed record CampaignListFilter(
    SubjectType SubjectType,
    int SubjectId,
    int? CampaignId,
    string? Search,
    CampaignSort Sort,
    ListRange Range);

public enum CampaignSort
{
    Id,
    Name
}

public sealed record CampaignListResult(IReadOnlyList<CampaignMetadata> Items, int Total);

