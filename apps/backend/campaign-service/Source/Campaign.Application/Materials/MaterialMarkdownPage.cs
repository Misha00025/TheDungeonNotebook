using Tdn.Campaigns.Common;

namespace Tdn.Campaigns.Materials;

internal static class MaterialMarkdownPage
{
    public static MarkdownPage Create(
        MaterialArea area,
        int campaignId,
        Guid materialId,
        MaterialDocument document) =>
        new(
            campaignId,
            materialId,
            area switch
            {
                MaterialArea.World => MarkdownOwner.WorldMaterial,
                MaterialArea.System => MarkdownOwner.SystemMaterial,
                _ => throw new ArgumentOutOfRangeException(nameof(area))
            },
            document switch
            {
                MaterialDocument.Content => false,
                MaterialDocument.Secrets => true,
                _ => throw new ArgumentOutOfRangeException(nameof(document))
            });
}
