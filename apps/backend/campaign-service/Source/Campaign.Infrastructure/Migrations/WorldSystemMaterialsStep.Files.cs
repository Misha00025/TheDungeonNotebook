using System.Text;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Materials;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed partial class WorldSystemMaterialsStep
{
    private readonly Dictionary<(Guid Id, MaterialDocument Document), string> sourceDocuments = [];

    private string SourcePath(SourceMaterial material, MaterialDocument document)
    {
        var suffix = document == MaterialDocument.Content ? ".md" : ".gm.md";
        return Path.Combine(files.Root, material.CampaignId.ToString(System.Globalization.CultureInfo.InvariantCulture),
            $"{material.Id:N}{suffix}");
    }

    private string TargetPath(SourceMaterial material, MaterialDocument document)
    {
        var owner = material.Scope == "world" ? MarkdownOwner.WorldMaterial : MarkdownOwner.SystemMaterial;
        return files.DocumentPath(new MarkdownPage(
            material.CampaignId,
            material.Id,
            owner,
            document == MaterialDocument.Secrets));
    }

    private async Task CaptureSourceFilesAsync(CancellationToken cancellationToken)
    {
        sourceFileDigests.Clear();
        sourceDocumentPaths.Clear();
        sourceDocuments.Clear();
        hadLiveFiles = false;
        var root = files.Root;
        FileAttributes rootAttributes;
        try
        {
            rootAttributes = File.GetAttributes(root);
        }
        catch (FileNotFoundException)
        {
            if (source.Count != 0)
                throw Diagnostic("WorldContent:RootPath", "The required source material root is missing.");
            var parent = Path.GetDirectoryName(root);
            if (string.IsNullOrEmpty(parent) || !Directory.Exists(parent))
                throw Diagnostic("WorldContent:RootPath", "The configured material root is unavailable.");
            _ = Directory.EnumerateFileSystemEntries(parent).Take(1).ToArray();
            return;
        }
        catch (DirectoryNotFoundException)
        {
            if (source.Count != 0)
                throw Diagnostic("WorldContent:RootPath", "The required source material root is missing.");
            var parent = Path.GetDirectoryName(root);
            if (string.IsNullOrEmpty(parent) || !Directory.Exists(parent))
                throw Diagnostic("WorldContent:RootPath", "The configured material root is unavailable.");
            _ = Directory.EnumerateFileSystemEntries(parent).Take(1).ToArray();
            return;
        }
        catch (UnauthorizedAccessException)
        {
            throw Diagnostic("WorldContent:RootPath", "The configured material root is inaccessible.");
        }
        if ((rootAttributes & FileAttributes.Directory) == 0)
            throw Diagnostic("WorldContent:RootPath", "The configured material root is not a directory.");
        if ((rootAttributes & FileAttributes.ReparsePoint) != 0)
            throw Diagnostic("WorldContent:RootPath", "The configured material root cannot be a symbolic link.");

        var filesOnDisk = EnumerateFilesWithoutLinks(root).ToArray();
        var sourceExpected = new Dictionary<string, (Guid Id, MaterialDocument Document)>(StringComparer.Ordinal);
        foreach (var material in source.Values)
        {
            foreach (var document in new[] { MaterialDocument.Content, MaterialDocument.Secrets })
            {
                var path = SourcePath(material, document);
                var exists = TryGetFile(path, $"WorldMaterials materialId={FormatGuid(material.Id)}");
                if (document == MaterialDocument.Content && !exists)
                    throw Diagnostic($"WorldMaterials materialId={FormatGuid(material.Id)}", "The required source document is missing.");
                if (!exists)
                    continue;
                var digest = await HashFileAsync(path, cancellationToken);
                sourceDocuments.Add((material.Id, document), digest);
                var relative = Path.GetRelativePath(root, path);
                sourceExpected.Add(relative, (material.Id, document));
                sourceDocumentPaths.Add(relative, (material.Id, document));
            }
        }

        foreach (var file in filesOnDisk)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var relative = Path.GetRelativePath(root, file);
            var slash = relative.Replace('\\', '/');
            if (slash.StartsWith("content/", StringComparison.Ordinal))
            {
                hadLiveFiles = true;
                continue;
            }
            if (IsTechnicalFile(relative))
                continue;
            if (!sourceExpected.TryGetValue(relative, out var key))
                throw Diagnostic("WorldContent:RootPath", "An unexplained source material file exists.");
            sourceFileDigests.Add(relative, sourceDocuments[key]);
        }
        if (sourceFileDigests.Count != sourceExpected.Count)
            throw Diagnostic("WorldContent:RootPath", "A source material document inventory is incomplete.");
    }

    private async Task<bool> ValidateLiveRootAsync(CancellationToken cancellationToken)
    {
        var liveRoot = files.LiveRoot;
        FileAttributes liveAttributes;
        try
        {
            liveAttributes = File.GetAttributes(liveRoot);
        }
        catch (FileNotFoundException)
        {
            var rootParent = Path.GetDirectoryName(files.Root);
            if (rootParent is null || !Directory.Exists(rootParent))
                throw Diagnostic("WorldContent:RootPath/content", "The live material root is unavailable.");
            return false;
        }
        catch (DirectoryNotFoundException)
        {
            var rootParent = Path.GetDirectoryName(files.Root);
            if (rootParent is null || !Directory.Exists(rootParent))
                throw Diagnostic("WorldContent:RootPath/content", "The live material root is unavailable.");
            return false;
        }
        catch (UnauthorizedAccessException)
        {
            throw Diagnostic("WorldContent:RootPath/content", "The live material root is inaccessible.");
        }
        if ((liveAttributes & FileAttributes.Directory) == 0)
            throw Diagnostic("WorldContent:RootPath/content", "The live material root is not a directory.");
        if ((liveAttributes & FileAttributes.ReparsePoint) != 0)
            throw Diagnostic("WorldContent:RootPath/content", "The live material root cannot be a symbolic link.");
        return true;
    }

    private async Task ValidateFilesAsync(bool requireComplete, CancellationToken cancellationToken)
    {
        _ = await ValidateLiveRootAsync(cancellationToken);
        var currentSources = new Dictionary<string, string>(StringComparer.Ordinal);
        var livePaths = new HashSet<string>(StringComparer.Ordinal);
        var filesOnDisk = EnumerateFilesWithoutLinks(files.Root).ToArray();
        foreach (var file in filesOnDisk)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var relative = Path.GetRelativePath(files.Root, file);
            if (relative.Replace('\\', '/').StartsWith("content/", StringComparison.Ordinal))
            {
                livePaths.Add(Path.GetFullPath(file));
                continue;
            }
            if (IsTechnicalFile(file))
                continue;
            if (!sourceFileDigests.TryGetValue(relative, out var expectedDigest) ||
                !sourceDocumentPaths.TryGetValue(relative, out var documentKey))
                throw Diagnostic("WorldContent:RootPath", "An unexplained source material file exists.");
            var tempPath = TargetPath(source[documentKey.Id], documentKey.Document) + ".002-migration.tmp";
            var digest = await HashSourceAndCheckTempPrefixAsync(
                file,
                TryGetFile(tempPath, $"materialId={FormatGuid(documentKey.Id)}") ? tempPath : null,
                cancellationToken);
            if (!string.Equals(expectedDigest, digest, StringComparison.Ordinal))
                throw Diagnostic($"WorldMaterials materialId={FormatGuid(documentKey.Id)}", "A retained source document changed.");
            currentSources.Add(relative, digest);
        }
        if (currentSources.Count != sourceFileDigests.Count ||
            sourceFileDigests.Any(pair => !currentSources.TryGetValue(pair.Key, out var value) ||
                                          !string.Equals(pair.Value, value, StringComparison.Ordinal)))
            throw Diagnostic("WorldContent:RootPath", "The retained source document inventory changed.");

        foreach (var (key, digest) in sourceDocuments)
        {
            var material = source[key.Id];
            var targetPath = TargetPath(material, key.Document);
            var tempPath = targetPath + ".002-migration.tmp";
            if (TryGetFile(targetPath, $"materialId={FormatGuid(key.Id)}"))
            {
                if (!string.Equals(await HashFileAsync(targetPath, cancellationToken), digest, StringComparison.Ordinal))
                    throw Diagnostic($"materialId={FormatGuid(key.Id)}", "The target document differs from its source.");
            }
            else if (requireComplete)
            {
                throw Diagnostic($"materialId={FormatGuid(key.Id)}", "The target document is missing.");
            }
            if (requireComplete && TryGetFile(tempPath, $"materialId={FormatGuid(key.Id)}"))
                throw Diagnostic($"materialId={FormatGuid(key.Id)}", "A migration temporary document remains after publication.");
        }
        var expectedLivePaths = new HashSet<string>(StringComparer.Ordinal);
        foreach (var document in sourceDocuments)
        {
            var target = Path.GetFullPath(TargetPath(source[document.Key.Id], document.Key.Document));
            expectedLivePaths.Add(target);
            expectedLivePaths.Add(target + ".002-migration.tmp");
        }
        if (livePaths.Any(path => !expectedLivePaths.Contains(path)))
            throw Diagnostic("WorldContent:RootPath/content", "An unexplained live material file exists.");
    }

    private async Task CopyFilesAsync(CancellationToken cancellationToken)
    {
        await ValidateFilesAsync(requireComplete: false, cancellationToken);
        foreach (var (key, digest) in sourceDocuments)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var material = source[key.Id];
            var sourcePath = SourcePath(material, key.Document);
            var targetPath = TargetPath(material, key.Document);
            var tempPath = targetPath + ".002-migration.tmp";
            Directory.CreateDirectory(Path.GetDirectoryName(targetPath)!);
            if (TryGetFile(targetPath, $"materialId={FormatGuid(key.Id)}"))
            {
                if (!string.Equals(await HashFileAsync(targetPath, cancellationToken), digest, StringComparison.Ordinal))
                    throw Diagnostic($"materialId={FormatGuid(key.Id)}", "The existing target document differs.");
                if (TryGetFile(tempPath, $"materialId={FormatGuid(key.Id)}"))
                    File.Delete(tempPath);
                continue;
            }
            if (TryGetFile(tempPath, $"materialId={FormatGuid(key.Id)}"))
            {
                var prefixLength = new FileInfo(tempPath).Length;
                await using var input = new FileStream(sourcePath, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, true);
                input.Position = prefixLength;
                await using (var output = new FileStream(
                                 tempPath, FileMode.Append, FileAccess.Write, FileShare.None, 81920, true))
                    await input.CopyToAsync(output, cancellationToken);
            }
            else
            {
                await using var input = new FileStream(sourcePath, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, true);
                await using (var output = new FileStream(
                                 tempPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, true))
                {
                    await input.CopyToAsync(output, cancellationToken);
                    await output.FlushAsync(cancellationToken);
                }
            }
            if (!string.Equals(await HashFileAsync(tempPath, cancellationToken), digest, StringComparison.Ordinal))
                throw Diagnostic($"materialId={FormatGuid(key.Id)}", "The staged document differs from its source.");
            try
            {
                File.Move(tempPath, targetPath, false);
            }
            catch (IOException) when (File.Exists(targetPath))
            {
                if (!string.Equals(await HashFileAsync(targetPath, cancellationToken), digest, StringComparison.Ordinal))
                    throw Diagnostic($"materialId={FormatGuid(key.Id)}", "The target document differs from its source.");
            }
            if (TryGetFile(tempPath, $"materialId={FormatGuid(key.Id)}"))
                File.Delete(tempPath);
        }
        await ValidateFilesAsync(requireComplete: true, cancellationToken);
    }

    private static IEnumerable<string> EnumerateFilesWithoutLinks(string root)
    {
        if (!Directory.Exists(root))
            yield break;
        var pending = new Stack<string>();
        pending.Push(root);
        while (pending.TryPop(out var directory))
        {
            foreach (var entry in Directory.EnumerateFileSystemEntries(directory))
            {
                var attributes = File.GetAttributes(entry);
                if ((attributes & FileAttributes.ReparsePoint) != 0)
                    throw Diagnostic("WorldContent:RootPath", "A material path is a symbolic link.");
                if ((attributes & FileAttributes.Directory) != 0)
                    pending.Push(entry);
                else
                    yield return entry;
            }
        }
    }

    private static bool TryGetFile(string path, string key)
    {
        try
        {
            var attributes = File.GetAttributes(path);
            if ((attributes & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0)
                throw Diagnostic(key, "A material document is not a regular file.");
            return true;
        }
        catch (FileNotFoundException)
        {
            return false;
        }
        catch (DirectoryNotFoundException)
        {
            return false;
        }
        catch (UnauthorizedAccessException)
        {
            throw Diagnostic(key, "A material document is inaccessible.");
        }
    }

    private static bool IsTechnicalFile(string path)
    {
        var name = Path.GetFileName(path);
        if (name.EndsWith(".lock", StringComparison.Ordinal))
            return IsLegacyDocumentName(name[..^5]);
        if (!name.EndsWith(".tmp", StringComparison.Ordinal))
            return false;
        var stem = name[..^4];
        var marker = stem.LastIndexOf('.');
        var token = marker < 0 ? string.Empty : stem[(marker + 1)..];
        return token.Length == 32 && token.All(Uri.IsHexDigit) &&
               IsLegacyDocumentName(stem[..marker]);
    }

    private static bool IsLegacyDocumentName(string name) =>
        name.Length == 35 && name.EndsWith(".md", StringComparison.Ordinal) &&
        name[..32].All(Uri.IsHexDigit) ||
        name.Length == 38 && name.EndsWith(".gm.md", StringComparison.Ordinal) &&
        name[..32].All(Uri.IsHexDigit);
}
