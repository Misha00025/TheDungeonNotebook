using Tdn.Campaigns.Calendars.V1;

namespace Tdn.Campaigns.Journal;

public enum JournalKind
{
    Quest = 0,
    Promise = 1
}

public enum JournalSide
{
    First = 0,
    Second = 1
}

public sealed class JournalRecord
{
    private JournalRecord()
    {
    }

    public Guid Id { get; private set; }
    public int CampaignId { get; private set; }
    public int AuthorType { get; private set; }
    public int AuthorId { get; private set; }
    public JournalKind Kind { get; private set; }
    public string Title { get; private set; } = string.Empty;
    public bool Closed { get; private set; }
    public int? DeadlineYear { get; private set; }
    public int? DeadlineMonth { get; private set; }
    public int? DeadlineDay { get; private set; }
    public string? HistoricalDeadline { get; private set; }

    public static JournalRecord Create(
        Guid id,
        int campaignId,
        int authorType,
        int authorId,
        JournalKind kind,
        string title,
        bool closed = false,
        GameDate? deadline = null,
        string? historicalDeadline = null)
    {
        if (id == Guid.Empty || !Enum.IsDefined(kind) || string.IsNullOrWhiteSpace(title))
            throw Error("invalid_record", "A journal record requires an ID, a supported kind and a non-blank title.");
        if (deadline is not null && historicalDeadline is not null)
            throw Error("invalid_deadline", "A record cannot have both a live and historical deadline.");
        if (deadline is not null)
            ValidateDate(deadline);

        return new JournalRecord
        {
            Id = id,
            CampaignId = campaignId,
            AuthorType = authorType,
            AuthorId = authorId,
            Kind = kind,
            Title = title,
            Closed = closed,
            DeadlineYear = deadline?.Year,
            DeadlineMonth = deadline?.Month,
            DeadlineDay = deadline?.Day,
            HistoricalDeadline = historicalDeadline
        };
    }

    public GameDate? GetLiveDeadline() =>
        DeadlineYear is int year &&
        DeadlineMonth is int month &&
        DeadlineDay is int day
            ? new GameDate(year, month, day)
            : null;

    public void SetTitle(string title)
    {
        if (string.IsNullOrWhiteSpace(title))
            throw Error("invalid_record", "A journal record title must not be blank.");
        Title = title;
    }

    public void SetClosed(bool closed) => Closed = closed;

    public void SetLiveDeadline(GameDate date)
    {
        ValidateDate(date);
        DeadlineYear = date.Year;
        DeadlineMonth = date.Month;
        DeadlineDay = date.Day;
        HistoricalDeadline = null;
    }

    public void ClearDeadline()
    {
        if (HistoricalDeadline is not null)
            return;
        DeadlineYear = null;
        DeadlineMonth = null;
        DeadlineDay = null;
    }

    private static void ValidateDate(GameDate date)
    {
        if (date.Year < 1 || date.Month < 1 || date.Day < 1)
            throw Error("invalid_deadline", "A live deadline must use positive date coordinates.");
    }

    private static JournalDomainException Error(string code, string message) => new(code, message);
}

public sealed class JournalParticipant
{
    private JournalParticipant()
    {
    }

    public int CampaignId { get; private set; }
    public Guid RecordId { get; private set; }
    public JournalSide Side { get; private set; }
    public int Position { get; private set; }
    public Guid? CharacterId { get; private set; }
    public string? Name { get; private set; }

    public static JournalParticipant Create(
        int campaignId,
        Guid recordId,
        JournalSide side,
        int position,
        Guid? characterId,
        string? name)
    {
        if (recordId == Guid.Empty || !Enum.IsDefined(side) || position < 0 ||
            (characterId is null) == string.IsNullOrWhiteSpace(name) ||
            characterId == Guid.Empty)
            throw new JournalDomainException(
                "invalid_participants",
                "Each participant requires exactly one valid character ID or non-blank name.");

        return new JournalParticipant
        {
            CampaignId = campaignId,
            RecordId = recordId,
            Side = side,
            Position = position,
            CharacterId = characterId,
            Name = name
        };
    }
}

public sealed class JournalDomainException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}
