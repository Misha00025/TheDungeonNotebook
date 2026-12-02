namespace Tdn.Campaigns.Configuration;

public sealed class CharacterCreationOptions
{
    public string ConnectionString { get; set; } = string.Empty;
    public string KeyPrefix { get; set; } = "tdn:campaign:character-create:";
    public TimeSpan Retention { get; set; } = TimeSpan.FromMinutes(5);
}
