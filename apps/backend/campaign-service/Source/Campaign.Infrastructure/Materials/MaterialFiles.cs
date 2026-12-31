using Microsoft.Extensions.Options;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Materials;
using Tdn.Campaigns.WorldContent;

namespace Tdn.Campaigns.Persistence;

public sealed class MaterialFiles(IOptions<WorldContentOptions> options) : IMaterialFiles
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

    public async Task<byte[]> ReadAsync(
        MaterialArea area,
        int campaignId,
        Guid materialId,
        MaterialDocument document,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var path = DocumentPath(area, campaignId, materialId, document);
        try
        {
            if (!EnsureSafeDirectory(Path.GetDirectoryName(path)!))
                return [];
            EnsureSafeFile(path);
            var bytes = await File.ReadAllBytesAsync(path, cancellationToken);
            if (!System.Text.Unicode.Utf8.IsValid(bytes))
                throw new InvalidDataException("A stored Markdown document is not valid UTF-8.");
            return bytes;
        }
        catch (FileNotFoundException)
        {
            return [];
        }
        catch (DirectoryNotFoundException)
        {
            return [];
        }
        catch (InvalidDataException)
        {
            throw;
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            throw new CampaignStoreException(writeOutcomeUnknown: false);
        }
    }

    public async Task<IMaterialFileStage> PrepareAsync(
        MaterialArea area,
        int campaignId,
        Guid materialId,
        MaterialDocument document,
        byte[] content,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(content);
        if (content.Length == 0)
            throw new ArgumentException("Only non-empty documents can be staged.", nameof(content));
        cancellationToken.ThrowIfCancellationRequested();

        var path = DocumentPath(area, campaignId, materialId, document);
        var directory = Path.GetDirectoryName(path)!;
        string? temporary = null;
        var temporaryCreated = false;
        try
        {
            EnsureSafeDirectory(directory, create: true);
            EnsureSafeFile(path);
            temporary = Path.Combine(directory, $".{Guid.NewGuid():N}.tmp");
            await using (var stream = new FileStream(
                temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None, bufferSize: 4096, useAsync: true))
            {
                temporaryCreated = true;
                await stream.WriteAsync(content, cancellationToken);
            }
            return new StagedFile(this, path, temporary, cancellationToken);
        }
        catch (Exception exception)
        {
            if (temporaryCreated)
                DeleteTempSafely(directory, temporary!);
            if (exception is IOException or UnauthorizedAccessException or System.Security.SecurityException)
                throw new CampaignStoreException(writeOutcomeUnknown: false);
            throw;
        }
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
        try
        {
            if (!EnsureSafeDirectory(Path.GetDirectoryName(path)!))
                return Task.CompletedTask;
            EnsureSafeFile(path);
            File.Delete(path);
        }
        catch (FileNotFoundException)
        {
        }
        catch (DirectoryNotFoundException)
        {
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            throw new CampaignStoreException(writeOutcomeUnknown: false);
        }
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

    private bool EnsureSafeDirectory(string path, bool create = false)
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
                if (!create)
                    return false;
                Directory.CreateDirectory(current);
                attributes = File.GetAttributes(current);
            }
            catch (DirectoryNotFoundException)
            {
                if (!create)
                    return false;
                Directory.CreateDirectory(current);
                attributes = File.GetAttributes(current);
            }

            if ((attributes & FileAttributes.ReparsePoint) != 0)
                throw new IOException("A live materials directory must not be a symbolic link.");
            if ((attributes & FileAttributes.Directory) == 0)
                throw new IOException("A live materials path component must be a directory.");
        }

        return true;
    }

    private static void EnsureSafeFile(string path)
    {
        try
        {
            var attributes = File.GetAttributes(path);
            if ((attributes & FileAttributes.ReparsePoint) != 0)
                throw new IOException("A live materials document must not be a symbolic link.");
            if ((attributes & FileAttributes.Directory) != 0)
                throw new IOException("A live materials document path must be a file.");
        }
        catch (FileNotFoundException)
        {
        }
        catch (DirectoryNotFoundException)
        {
        }
    }

    private void DeleteTempSafely(string directory, string path)
    {
        try
        {
            if (!EnsureSafeDirectory(directory))
                return;
            EnsureSafeFile(path);
            File.Delete(path);
        }
        catch
        {
        }
    }

    private void Publish(string path, string temporary, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        try
        {
            if (!EnsureSafeDirectory(Path.GetDirectoryName(path)!))
                throw new DirectoryNotFoundException();
            EnsureSafeFile(temporary);
            EnsureSafeFile(path);
            File.Move(temporary, path, overwrite: true);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            throw new CampaignStoreException(writeOutcomeUnknown: false);
        }
    }

    private sealed class StagedFile(
        MaterialFiles owner,
        string path,
        string temporary,
        CancellationToken cancellationToken) : IMaterialFileStage
    {
        private bool published;

        public void Publish()
        {
            owner.Publish(path, temporary, cancellationToken);
            published = true;
        }

        public void Dispose()
        {
            if (!published)
                owner.DeleteTempSafely(Path.GetDirectoryName(temporary)!, temporary);
        }
    }
}
