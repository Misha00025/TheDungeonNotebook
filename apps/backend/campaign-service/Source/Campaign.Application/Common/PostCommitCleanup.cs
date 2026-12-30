namespace Tdn.Campaigns.Common;

internal static class PostCommitCleanup
{
    internal static async Task TryAsync(Func<CancellationToken, Task> cleanup)
    {
        try
        {
            await cleanup(CancellationToken.None);
        }
        catch (Exception)
        {
        }
    }
}
