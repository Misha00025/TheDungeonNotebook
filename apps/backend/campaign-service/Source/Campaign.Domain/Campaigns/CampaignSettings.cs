namespace Tdn.Campaigns.Campaigns;

public sealed record CampaignDefinitionAccessSettings(bool MembersCanReadDefinitions);

public sealed record CampaignSettings(CampaignDefinitionAccessSettings Access);
