using Microsoft.Extensions.Options;
using Tdn.Campaigns.Materials;
using Tdn.Campaigns.WorldContent;

namespace Tdn.Campaigns.Persistence;

public sealed class MaterialFiles(IOptions<WorldContentOptions> options) : IMaterialFileCleanup
{
    internal string Root { get; } = Path.GetFullPath(options.Value.RootPath);

    internal string LiveRoot => Path.Combine(Root, "content");

    internal string CampaignDirectory(int campaignId) =>
        Path.Combine(LiveRoot, campaignId.ToString(System.Globalization.CultureInfo.InvariantCulture));

    internal string DocumentPath(
        MaterialArea area,
        int campaignId,
        Guid materialId,
        MaterialDocument document)
    {
        var directory = area switch
        {
            MaterialArea.World => "world-materials",
            MaterialArea.System => "system-materials",
            _ => throw new ArgumentOutOfRangeException(nameof(area))
        };
        var suffix = document switch
        {
            MaterialDocument.Content => ".md",
            MaterialDocument.Secrets => ".gm.md",
            _ => throw new ArgumentOutOfRangeException(nameof(document))
        };

        return Path.Combine(
            CampaignDirectory(campaignId),
            directory,
            $"{materialId:N}{suffix}");
    }

    public Task DeleteAsync(
        MaterialArea area,
        int campaignId,
        Guid materialId,
        MaterialDocument document,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var path = DocumentPath(area, campaignId, materialId, document);
        if (EnsureSafeDirectory(Path.GetDirectoryName(path)!))
            File.Delete(path);
        return Task.CompletedTask;
    }

    public Task DeleteCampaignAsync(int campaignId, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var path = CampaignDirectory(campaignId);
        if (EnsureSafeDirectory(path))
        {
            try
            {
                Directory.Delete(path, recursive: true);
            }
            catch (DirectoryNotFoundException)
            {
            }
        }
        cancellationToken.ThrowIfCancellationRequested();
        return Task.CompletedTask;
    }

    private bool EnsureSafeDirectory(string path)
    {
        var current = LiveRoot;
        var relative = Path.GetRelativePath(current, path);
        string[] parts = relative == "."
            ? []
            : relative.Split(Path.DirectorySeparatorChar, StringSplitOptions.RemoveEmptyEntries);
        foreach (var part in new[] { "." }.Concat(parts))
        {
            if (part != ".")
                current = Path.Combine(current, part);
            FileAttributes attributes;
            try
            {
                attributes = File.GetAttributes(current);
            }
            catch (FileNotFoundException)
            {
                return false;
            }
            catch (DirectoryNotFoundException)
            {
                return false;
            }

            if ((attributes & FileAttributes.ReparsePoint) != 0)
                throw new IOException("A live materials directory must not be a symbolic link.");
            if ((attributes & FileAttributes.Directory) == 0)
                throw new IOException("A live materials path component must be a directory.");
        }

        return true;
    }
}
