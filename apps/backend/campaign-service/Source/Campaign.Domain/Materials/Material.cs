namespace Tdn.Campaigns.Materials;

public enum MaterialArea
{
    World = 0,
    System = 1
}

public abstract class Material
{
    protected Material()
    {
    }

    public Guid Id { get; private set; }
    public int CampaignId { get; private set; }
    public string Title { get; private set; } = string.Empty;
    public string Description { get; private set; } = string.Empty;
    public string? TypeKey { get; private set; }
    public string[] Tags { get; private set; } = [];
    public bool IsPublic { get; private set; }

    public static Material Create(
        MaterialArea area,
        Guid id,
        int campaignId,
        string title,
        string description,
        string? typeKey,
        string[] tags)
    {
        if (id == Guid.Empty)
            throw Error("invalid_material", "A material requires a non-empty ID.");

        Material material = area switch
        {
            MaterialArea.World => new WorldMaterial(),
            MaterialArea.System => new SystemMaterial(),
            _ => throw Error("invalid_material", "A material requires a supported area.")
        };

        material.Change(title, description, typeKey, tags, false);
        material.Id = id;
        material.CampaignId = campaignId;
        return material;
    }

    public void Change(string title, string description, string? typeKey, string[] tags, bool isPublic)
    {
        if (string.IsNullOrWhiteSpace(title))
            throw Error("invalid_title", "A material title must not be blank.");
        if (description is null || tags is null || tags.Any(tag => string.IsNullOrEmpty(tag)))
            throw Error("invalid_material", "A material requires a description and non-empty tags.");
        if (typeKey is not null && string.IsNullOrWhiteSpace(typeKey))
            throw Error("invalid_material_type", "A material type key must be null or non-blank.");

        Title = title;
        Description = description;
        TypeKey = typeKey;
        Tags = tags.ToArray();
        IsPublic = isPublic;
    }

    private static MaterialDomainException Error(string code, string message) => new(code, message);
}

public sealed class WorldMaterial : Material
{
    internal WorldMaterial()
    {
    }
}

public sealed class SystemMaterial : Material
{
    internal SystemMaterial()
    {
    }
}

public sealed class MaterialDomainException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}
