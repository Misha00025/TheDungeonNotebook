using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Catalog;

public sealed class SkillModifiers(ITemplateReader templates, IFormulaReader formulas)
{
    public static void ValidateStructure(SkillActivation? activation)
    {
        if (activation is null) return;
        if (activation.Modifiers is null || !activation.IsSwitchable && activation.Modifiers.Length != 0)
            throw Invalid("invalid_skill_activation", "modifiers must be present, and must be empty when isSwitchable is false.");
        foreach (var modifier in activation.Modifiers)
        {
            if (modifier is null || modifier.Target is null || modifier.Bindings is null ||
                modifier.FormulaId == Guid.Empty || !Enum.IsDefined(modifier.Operation) ||
                !FormulaRules.IsStructurallyValid(modifier.Target) ||
                modifier.Bindings.Values.Any(binding => !FormulaRules.IsStructurallyValid(binding)))
                throw Invalid("invalid_skill_activation", "Modifier target, operation, formulaId, and bindings are required.");
        }
    }

    public async Task<AppliedModifier[]> SnapshotAsync(int campaignId, Guid entryId, SkillActivation activation, CancellationToken ct)
    {
        var contents = await ReadFormulaContentsAsync(campaignId, activation.Modifiers, ct);
        var result = new AppliedModifier[activation.Modifiers.Length];
        for (var index = 0; index < activation.Modifiers.Length; index++)
        {
            var modifier = activation.Modifiers[index];
            if (!contents.TryGetValue(modifier.FormulaId, out var formula))
                throw new DomainException(503, "content_unavailable", "The published formula content is unavailable.", modifier.FormulaId);
            result[index] = new AppliedModifier(
                Guid.NewGuid(), "Skill", entryId, modifier.Target, modifier.Operation,
                formula with { Parameters = formula.Parameters.ToArray() },
                new Dictionary<string, FieldSource>(modifier.Bindings, StringComparer.Ordinal));
        }
        return result;
    }

    public async Task ValidateAsync(int campaignId, SkillActivation activation, CancellationToken ct)
    {
        ValidateStructure(activation);
        if (activation.Modifiers.Length == 0) return;

        var template = await templates.GetTemplateAsync(campaignId, ct);
        var formulaContent = await ReadFormulaContentsAsync(campaignId, activation.Modifiers, ct);
        try
        {
            foreach (var modifier in activation.Modifiers)
            {
                FormulaRules.ValidateSkillTarget(modifier.Target, template);
                FormulaRules.ValidateBindings(modifier.FormulaId, formulaContent, modifier.Bindings, template);
            }
        }
        catch (SheetDomainException exception)
        {
            throw Invalid(exception.Code, exception.Message);
        }
    }

    private Task<IReadOnlyDictionary<Guid, FormulaContent>> ReadFormulaContentsAsync(
        int campaignId,
        IReadOnlyCollection<SkillActivationModifier> modifiers,
        CancellationToken ct)
    {
        var formulaIds = modifiers.Select(modifier => modifier.FormulaId).Distinct().ToArray();
        return formulaIds.Length == 0
            ? Task.FromResult<IReadOnlyDictionary<Guid, FormulaContent>>(new Dictionary<Guid, FormulaContent>())
            : formulas.ReadAsync(campaignId, formulaIds, ct);
    }

    private static DomainException Invalid(string code, string message) => new(400, code, message);
}
