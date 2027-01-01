namespace Tdn.Campaigns.Common;

public sealed record MarkdownPage(int CampaignId, Guid OwnerId, MarkdownOwner Owner, bool Secrets = false);

public enum MarkdownOwner
{
    WorldMaterial,
    SystemMaterial,
    Character,
    Creature
}

public interface IMarkdownFiles
{
    Task<byte[]> ReadAsync(MarkdownPage page, CancellationToken cancellationToken);
    Task<IMarkdownStage> PrepareAsync(MarkdownPage page, byte[] content, CancellationToken cancellationToken);
    Task DeleteAsync(MarkdownPage page, CancellationToken cancellationToken);
}

public interface IMarkdownStage : IDisposable
{
    void Publish(bool overwrite = true);
}

public sealed class MarkdownDocuments(IMarkdownFiles files)
{
    public async Task<byte[]> GetAsync(
        MarkdownPage page,
        Func<CancellationToken, Task> requireRead,
        CancellationToken cancellationToken)
    {
        ValidatePage(page);
        await requireRead(cancellationToken);
        return await files.ReadAsync(page, cancellationToken);
    }

    public async Task PutAsync(
        MarkdownPage page,
        byte[] content,
        Func<CancellationToken, Task> requireWrite,
        Func<Func<CancellationToken, Task>, CancellationToken, Task> withOwnerLock,
        CancellationToken cancellationToken)
    {
        ValidatePage(page);
        await requireWrite(cancellationToken);
        if (!System.Text.Unicode.Utf8.IsValid(content))
            throw new ApplicationFailureException(
                ApplicationFailureCategory.InvalidInput,
                "invalid_request",
                "The Markdown document must be valid UTF-8.");

        using var staged = content.Length == 0
            ? null
            : await files.PrepareAsync(page, content, cancellationToken);
        await withOwnerLock(async ct =>
        {
            await requireWrite(ct);
            if (staged is null)
                await files.DeleteAsync(page, ct);
            else
                staged.Publish();
        }, cancellationToken);
    }

    private static void ValidatePage(MarkdownPage page)
    {
        ArgumentNullException.ThrowIfNull(page);
        if (page.Secrets && page.Owner is not (MarkdownOwner.WorldMaterial or MarkdownOwner.SystemMaterial))
            throw new ArgumentException("Secrets are only supported for material owners.", nameof(page));
    }
}
