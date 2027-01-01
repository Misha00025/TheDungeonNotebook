namespace Tdn.Campaigns.Sheets;

public enum Importance
{
    Background,
    Secondary,
    Key
}

public sealed class TemplateMetadata
{
    public int CampaignId { get; set; }
    public required string Name { get; set; }
    public string Description { get; set; } = string.Empty;
}

public sealed class CharacterMetadata
{
    public Guid Id { get; set; }
    public int CampaignId { get; set; }
    public required string Name { get; set; }
    public string Description { get; set; } = string.Empty;
    public Importance Importance { get; set; } = Importance.Background;
}

public sealed class BestiaryCreature
{
    public Guid Id { get; set; }
    public int CampaignId { get; set; }
    public required string Name { get; set; }
    public string Description { get; set; } = string.Empty;
}

public sealed class CharacterAssignment
{
    public int CampaignId { get; set; }
    public Guid CharacterId { get; set; }
    public int UserId { get; set; }
    public bool CanWrite { get; set; }
}

public sealed class FormulaMetadata
{
    public Guid Id { get; set; }
    public int CampaignId { get; set; }
    public required string Name { get; set; }
}

public sealed class ViewMetadata
{
    public Guid Id { get; set; }
    public int CampaignId { get; set; }
    public required string Name { get; set; }
}
