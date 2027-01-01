using System.Text.Json;

namespace Tdn.Campaigns.Views;

public sealed record Layout(string NodeKey, string Title, JsonElement Params, Layout[] Children)
{
    public string Kind => "layout";
}

public sealed record ViewData(Layout[] Roots)
{
    public static ViewData Empty { get; } = new([]);
}

public sealed record PresentationSettings(
    Dictionary<string, Guid> Defaults,
    Dictionary<string, JsonElement> ContextParams)
{
    public static PresentationSettings Empty => new(
        new Dictionary<string, Guid>(StringComparer.Ordinal),
        new Dictionary<string, JsonElement>(StringComparer.Ordinal));

    public PresentationSettings Merge(PresentationPatch patch)
    {
        var defaults = new Dictionary<string, Guid>(Defaults, StringComparer.Ordinal);
        foreach (var (key, value) in patch.Defaults)
        {
            if (value is { } viewId) defaults[key] = viewId;
            else defaults.Remove(key);
        }

        var contextParams = ContextParams.ToDictionary(x => x.Key, x => x.Value.Clone(), StringComparer.Ordinal);
        foreach (var (key, value) in patch.ContextParams)
        {
            if (value.ValueKind == JsonValueKind.Null)
                contextParams.Remove(key);
            else
                contextParams[key] = MergeJson(contextParams.GetValueOrDefault(key), value);
        }
        return new PresentationSettings(defaults, contextParams);
    }

    private static JsonElement MergeJson(JsonElement oldValue, JsonElement patchValue)
    {
        if (patchValue.ValueKind != JsonValueKind.Object)
            return patchValue.Clone();

        var merged = oldValue.ValueKind == JsonValueKind.Object
            ? oldValue.EnumerateObject().ToDictionary(x => x.Name, x => x.Value.Clone(), StringComparer.Ordinal)
            : new Dictionary<string, JsonElement>(StringComparer.Ordinal);
        foreach (var property in patchValue.EnumerateObject())
        {
            if (property.Value.ValueKind == JsonValueKind.Null)
                merged.Remove(property.Name);
            else
                merged[property.Name] = MergeJson(merged.GetValueOrDefault(property.Name), property.Value);
        }
        return JsonSerializer.SerializeToElement(merged);
    }
}

public sealed record PresentationPatch(
    Dictionary<string, Guid?> Defaults,
    Dictionary<string, JsonElement> ContextParams);

public static class ViewDataRules
{
    public static bool IsValid(Layout[]? roots)
    {
        if (roots is null) return false;
        var keys = new HashSet<string>(StringComparer.Ordinal);
        var pending = new Stack<Layout>();
        for (var index = roots.Length - 1; index >= 0; index--)
        {
            if (roots[index] is not { } root) return false;
            pending.Push(root);
        }

        while (pending.TryPop(out var layout))
        {
            if (layout is null || string.IsNullOrWhiteSpace(layout.NodeKey) || !keys.Add(layout.NodeKey) ||
                layout.Title is null || layout.Params.ValueKind == JsonValueKind.Undefined || layout.Children is null)
                return false;
            for (var index = layout.Children.Length - 1; index >= 0; index--)
            {
                if (layout.Children[index] is not { } child) return false;
                pending.Push(child);
            }
        }
        return true;
    }

    public static bool IsValid(PresentationSettings? settings) =>
        settings is { Defaults: not null, ContextParams: not null } &&
        settings.Defaults.All(entry => !string.IsNullOrEmpty(entry.Key) && entry.Value != Guid.Empty) &&
        settings.ContextParams.All(entry => !string.IsNullOrEmpty(entry.Key) && entry.Value.ValueKind != JsonValueKind.Undefined);
}
