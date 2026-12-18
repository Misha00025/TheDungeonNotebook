namespace Tdn.Campaigns.Journal;

public interface IJournalStore
{
    Task<IReadOnlyList<JournalRecord>> ListAsync(int campaignId, Guid? characterId, JournalKind? kind, bool? closed, CancellationToken ct);
    Task<JournalRecord?> GetAsync(int campaignId, Guid id, Guid? characterId, CancellationToken ct);
    Task<JournalRecord> CreateAsync(JournalRecord record, CancellationToken ct);
    Task<JournalWriteResult> UpdateAsync(int campaignId, Guid id, Guid? characterId, IReadOnlyCollection<Guid> targetCharacterIds, long expectedRevision, Func<JournalRecord, Task> validate, Action<JournalRecord> change, CancellationToken ct);
    Task<JournalWriteResult> DeleteAsync(int campaignId, Guid id, Guid? characterId, long expectedRevision, CancellationToken ct);
}

public enum JournalWriteResult { Updated, Deleted, NotFound, Conflict, ScopeLost }

public sealed class JournalInvalidCharacterException : Exception { }
public sealed class JournalInvalidStatusException : Exception { }
