namespace Tdn.Campaigns.Materials;

public sealed record MaterialType(string Key, string Name);

public sealed class MaterialSettings
{
    public MaterialSettings(IReadOnlyList<MaterialType> types)
    {
        if (types is null ||
            types.Any(type => type is null ||
                              string.IsNullOrWhiteSpace(type.Key) ||
                              string.IsNullOrWhiteSpace(type.Name)) ||
            types.Select(type => type.Key).Distinct(StringComparer.Ordinal).Count() != types.Count)
            throw Error("invalid_settings", "Material settings require non-blank types with unique keys.");

        Types = Array.AsReadOnly(types.ToArray());
    }

    public IReadOnlyList<MaterialType> Types { get; }

    public static MaterialSettings Defaults(MaterialArea area) =>
        area switch
        {
            MaterialArea.World => new MaterialSettings([
                new("lore", "Лор"),
                new("organization", "Организация"),
                new("location", "Локация")
            ]),
            MaterialArea.System => new MaterialSettings([
                new("rule", "Правило")
            ]),
            _ => throw Error("invalid_settings", "Material settings require a supported area.")
        };

    public void RequireSelection(string key)
    {
        if (!Types.Any(type => string.Equals(type.Key, key, StringComparison.Ordinal)))
            throw Error("invalid_material_type", "The material type key is not configured.");
    }

    private static MaterialDomainException Error(string code, string message) => new(code, message);
}
