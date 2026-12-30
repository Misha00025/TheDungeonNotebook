namespace Tdn.Campaigns.Campaigns;

public sealed class Campaign
{
    private Campaign()
    {
    }

    public Campaign(string name)
    {
        SetName(name);
    }

    public int Id { get; private set; }
    public string Name { get; private set; } = string.Empty;

    public static bool IsValidName(string? name) => !string.IsNullOrWhiteSpace(name);

    public void SetName(string name)
    {
        if (!IsValidName(name))
            throw new ArgumentException("A non-whitespace campaign name is required.", nameof(name));
        Name = name;
    }
}
