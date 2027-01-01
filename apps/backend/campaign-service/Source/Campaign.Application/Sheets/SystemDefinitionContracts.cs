using Tdn.Campaigns.Access;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Computation;

namespace Tdn.Campaigns.Sheets;

public sealed record TemplateMetadataChange(string? Name, string? Description);
public sealed record TemplateDataChange(BaseDefinition[]? BaseFields, VirtualDefinition[]? VirtualFields);
public sealed record FormulaMetadataChange(string? Name);
public sealed record FormulaDataChange(string? Expression, string[]? Parameters);
public sealed record TemplateResult(TemplateMetadata Metadata, TemplateData Data);
public sealed record FormulaResult(FormulaMetadata Metadata, FormulaContent Data);

public interface ICampaignDefinitionStore
{
    Task<TResult> WithCampaignGuardAsync<TResult>(
        int campaignId, bool exclusive, Func<ICampaignDefinitionTransaction, CancellationToken, Task<TResult>> operation,
        CancellationToken cancellationToken);
    Task<TemplateMetadata?> GetTemplateMetadataAsync(int campaignId, CancellationToken cancellationToken);
    Task<FormulaMetadata?> GetFormulaMetadataAsync(int campaignId, Guid id, CancellationToken cancellationToken);
    Task<NamedListPage<FormulaMetadata>> ListFormulaMetadataAsync(int campaignId, NamedListFilter filter, CancellationToken cancellationToken);
    Task<ViewMetadata?> GetViewMetadataAsync(int campaignId, Guid id, CancellationToken cancellationToken);
    Task<NamedListPage<ViewMetadata>> ListViewMetadataAsync(int campaignId, NamedListFilter filter, CancellationToken cancellationToken);
}

public interface ICampaignDefinitionTransaction
{
    Task<bool> LockTemplateAsync(int campaignId, bool exclusive, CancellationToken cancellationToken);
    Task<IReadOnlySet<Guid>> LockFormulasAsync(int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken);
    Task<TemplateMetadata?> GetTemplateMetadataAsync(int campaignId, CancellationToken cancellationToken);
    Task<FormulaMetadata?> GetFormulaMetadataAsync(int campaignId, Guid id, CancellationToken cancellationToken);
    Task<bool> LockViewAsync(int campaignId, Guid id, CancellationToken cancellationToken);
    Task<ViewMetadata?> GetViewMetadataAsync(int campaignId, Guid id, CancellationToken cancellationToken);
    Task<bool> AreViewsOwnedAsync(int campaignId, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken);
    void AddView(ViewMetadata metadata);
    void RemoveView(ViewMetadata metadata);
    void AddFormula(FormulaMetadata metadata);
    void RemoveFormula(FormulaMetadata metadata);
}

public interface ISkillFormulaReferenceReader
{
    Task<bool> IsFormulaReferencedAsync(int campaignId, Guid formulaId, CancellationToken cancellationToken);
}
