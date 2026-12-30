using Tdn.Campaigns.Common;

namespace Tdn.Campaigns.Journal;

public sealed record JournalCharacterAccess(Guid Id, string Name, bool? AssignmentCanWrite);

public sealed record JournalListQuery(
    Guid? CharacterId = null,
    string? Kind = null,
    bool? Closed = null,
    string? Search = null,
    string? Sort = null,
    string? Order = null,
    int? Offset = null,
    int? Limit = null,
    int? Year = null,
    int? Month = null);

public enum JournalSort
{
    Id,
    Title
}

public sealed record JournalListFilter(
    int CampaignId,
    bool IsAdmin,
    int? UserId,
    Guid? CharacterId,
    JournalKind? Kind,
    bool? Closed,
    string? Search,
    int? Year,
    int? Month,
    JournalSort Sort,
    ListRange Range);

public sealed record JournalListPage(IReadOnlyList<JournalRecord> Records, int Total);

public sealed record JournalRecordSnapshot(
    JournalRecord Record,
    IReadOnlyList<JournalParticipant> Participants);

public sealed record JournalParticipantInput(Guid? CharacterId, string? Name);

public sealed record ParticipantWithSide(JournalSide Side, JournalParticipantInput Participant);

public sealed record JournalParticipantView(
    string Name,
    string Side,
    Guid? CharacterId = null,
    bool? Restricted = null);

public sealed record JournalDateView(int Year, int Month, int Day);

public sealed record JournalMetadata(
    Guid Id,
    int? AuthorId,
    string Kind,
    string Title,
    bool Closed,
    JournalDateView? Deadline,
    string? HistoricalDeadline,
    IReadOnlyList<JournalParticipantView> Participants,
    bool CanManage);

public sealed record JournalFullRecord(JournalMetadata Metadata, string Description);

public sealed record JournalCollectionResult(IReadOnlyList<JournalMetadata> Items, int Total);

public sealed record JournalParticipantReplacement(JournalMetadata? Metadata, bool ScopeLost);

public sealed record JournalData(string Description);

public interface IJournalStore
{
    Task<JournalListPage> ListAsync(JournalListFilter filter, CancellationToken cancellationToken);

    Task<JournalRecord?> GetAsync(int campaignId, Guid recordId, CancellationToken cancellationToken);

    Task<IReadOnlyList<JournalParticipant>> GetParticipantsAsync(
        int campaignId,
        IReadOnlyCollection<Guid> recordIds,
        CancellationToken cancellationToken);

    Task<JournalRecordSnapshot> CreateAsync(
        JournalRecord record,
        IReadOnlyList<JournalParticipant> participants,
        CancellationToken cancellationToken);

    Task<JournalRecordSnapshot?> UpdateMetadataAsync(
        int campaignId,
        Guid recordId,
        Func<JournalRecord, IReadOnlyList<JournalParticipant>, CancellationToken, Task> validateAndChange,
        CancellationToken cancellationToken);

    Task<JournalRecordSnapshot?> ReplaceSideAsync(
        int campaignId,
        Guid recordId,
        JournalSide side,
        IReadOnlyList<JournalParticipant> replacements,
        Func<JournalRecord, IReadOnlyList<JournalParticipant>, CancellationToken, Task> validate,
        CancellationToken cancellationToken);

    Task<bool> DeleteAsync(
        int campaignId,
        Guid recordId,
        Func<JournalRecord, IReadOnlyList<JournalParticipant>, CancellationToken, Task> validate,
        CancellationToken cancellationToken);
}

public interface IJournalCharacterReadStore
{
    Task<IReadOnlyList<JournalCharacterAccess>> ReadAsync(
        int campaignId,
        IReadOnlyCollection<Guid> characterIds,
        int? userId,
        CancellationToken cancellationToken);
}

public interface IJournalDataStore
{
    Task<string?> GetDescriptionAsync(int campaignId, Guid recordId, CancellationToken cancellationToken);

    Task SetDescriptionAsync(int campaignId, Guid recordId, string description, CancellationToken cancellationToken);

    Task DeleteAsync(int campaignId, Guid recordId, CancellationToken cancellationToken);
}

public sealed class JournalDataStoreException(bool writeOutcomeUnknown) : Exception
{
    public bool WriteOutcomeUnknown { get; } = writeOutcomeUnknown;
}

public sealed class JournalStoreException(bool writeOutcomeUnknown) : Exception
{
    public bool WriteOutcomeUnknown { get; } = writeOutcomeUnknown;
}
