using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Computation;

public interface IFormulaReader
{
    Task<IReadOnlyDictionary<Guid, FormulaContent>> ReadAsync(
        int campaignId,
        IReadOnlyCollection<Guid> formulaIds,
        CancellationToken cancellationToken);
}

public interface IAppliedModifierProvider
{
    Task<IReadOnlyList<AppliedModifier>> GetAppliedModifiersAsync(
        int campaignId,
        Guid characterId,
        CancellationToken cancellationToken);
}

public sealed class ComputedSheetService(IFormulaReader formulas, IAppliedModifierProvider modifiers)
{
    public async Task<ComputationResult> CalculateAsync(
        int campaignId,
        Guid characterId,
        IReadOnlyList<ResolvedBaseField> baseFields,
        IReadOnlyList<VirtualDefinition> virtualFields,
        CancellationToken cancellationToken)
    {
        var formulaIds = virtualFields.Select(x => x.FormulaId).Distinct().ToArray();
        var formulaContent = formulaIds.Length == 0
            ? new Dictionary<Guid, FormulaContent>()
            : await formulas.ReadAsync(campaignId, formulaIds, cancellationToken);
        var appliedModifiers = await modifiers.GetAppliedModifiersAsync(campaignId, characterId, cancellationToken);
        return SheetCalculator.Calculate(baseFields, virtualFields, formulaContent, appliedModifiers);
    }
}
