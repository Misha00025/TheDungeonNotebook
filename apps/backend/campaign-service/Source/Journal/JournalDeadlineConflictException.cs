namespace Tdn.Campaigns.Journal;

public sealed class JournalDeadlineConflictException(IReadOnlyList<JournalDeadlineBlockerDto> blockers)
    : Exception("The proposed calendar would invalidate a deadline.")
{
    public IReadOnlyList<JournalDeadlineBlockerDto> Blockers { get; } = blockers;
}
