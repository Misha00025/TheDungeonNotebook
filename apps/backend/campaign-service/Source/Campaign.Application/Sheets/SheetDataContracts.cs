using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Views;

namespace Tdn.Campaigns.Sheets;

public interface ITemplateReader
{
    Task<TemplateData> GetTemplateAsync(int campaignId, CancellationToken cancellationToken);
}

public interface ITemplateDataStore : ITemplateReader
{
    Task SetTemplateAsync(int campaignId, TemplateData data, CancellationToken cancellationToken);
}

public interface ISheetDataStore
{
    Task<CharacterData> GetCharacterAsync(Guid id, CancellationToken cancellationToken);
    Task<CreatureData> GetCreatureAsync(Guid id, CancellationToken cancellationToken);
    Task ChangeCharacterAsync(Guid id, IReadOnlyList<PreparedFieldChange> changes, CancellationToken cancellationToken);
    Task ChangeCreatureAsync(Guid id, IReadOnlyList<PreparedFieldChange> changes, CancellationToken cancellationToken);
    Task InsertCharacterAsync(Guid id, CharacterData data, CancellationToken cancellationToken);
    Task DeleteCharacterAsync(Guid id, CancellationToken cancellationToken);
    Task DeleteCreatureAsync(Guid id, CancellationToken cancellationToken);
}

public interface IFormulaDataStore
{
    Task<FormulaContent> GetFormulaAsync(Guid id, CancellationToken cancellationToken);
    Task InsertFormulaAsync(Guid id, FormulaContent data, CancellationToken cancellationToken);
    Task SetFormulaAsync(Guid id, FormulaContent data, CancellationToken cancellationToken);
    Task DeleteFormulaAsync(Guid id, CancellationToken cancellationToken);
}

public interface ICharacterSettingsStore
{
    Task<CharacterSettings?> GetCharacterSettingsAsync(int campaignId, CancellationToken cancellationToken);
    Task SetCharacterSettingsAsync(int campaignId, CharacterSettings settings, CancellationToken cancellationToken);
}

public interface IViewDataStore
{
    Task<ViewData> GetViewAsync(Guid id, CancellationToken cancellationToken);
    Task SetViewAsync(Guid id, ViewData data, CancellationToken cancellationToken);
    Task DeleteViewAsync(Guid id, CancellationToken cancellationToken);
}

public interface IPresentationSettingsStore
{
    Task<PresentationSettings?> GetPresentationAsync(int campaignId, CancellationToken cancellationToken);
    Task SetPresentationAsync(int campaignId, PresentationSettings settings, CancellationToken cancellationToken);
}

public sealed class SheetStoreException(bool unavailable, bool writeOutcomeUnknown = false) : Exception
{
    public bool Unavailable { get; } = unavailable;
    public bool WriteOutcomeUnknown { get; } = writeOutcomeUnknown;
}
