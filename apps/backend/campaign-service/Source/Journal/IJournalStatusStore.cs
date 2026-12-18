namespace Tdn.Campaigns.Journal;

public interface IJournalStatusStore
{
    Task<IReadOnlyList<JournalStatus>> ListStatusesAsync(int campaignId, CancellationToken ct);
    Task<JournalStatus?> GetStatusAsync(int campaignId, Guid id, CancellationToken ct);
    Task<JournalStatus> CreateStatusAsync(JournalStatus status, CancellationToken ct);
    Task<bool> UpdateStatusAsync(int campaignId, Guid id, string name, long expectedRevision, CancellationToken ct);
    Task<JournalStatusWriteResult> DeleteStatusAsync(int campaignId, Guid id, long expectedRevision, CancellationToken ct);
}

public interface IJournalStatusAssignmentStore
{
    Task<JournalWriteResult> UpdateWithStatusAsync(int campaignId, Guid id, Guid? characterId, IReadOnlyCollection<Guid> targetCharacterIds, Guid? statusId, long expectedRevision, Func<JournalRecord, Task> validate, Action<JournalRecord> change, CancellationToken ct);
}

public enum JournalStatusWriteResult { Deleted, NotFound, Conflict }
