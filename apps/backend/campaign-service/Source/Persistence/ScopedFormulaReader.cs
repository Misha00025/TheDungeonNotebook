using Microsoft.EntityFrameworkCore;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

public sealed class ScopedFormulaReader(CampaignDbContext db, IFormulaDataStore data) : IFormulaReader
{
    public async Task<IReadOnlyDictionary<Guid, FormulaContent>> ReadAsync(
        int campaignId,
        IReadOnlyCollection<Guid> formulaIds,
        CancellationToken cancellationToken)
    {
        var requested = formulaIds.Distinct().ToArray();
        if (requested.Length == 0)
            return new Dictionary<Guid, FormulaContent>();

        var owned = await db.FormulaMetadata.AsNoTracking()
            .Where(formula => formula.CampaignId == campaignId && requested.Contains(formula.Id))
            .Select(formula => formula.Id)
            .Distinct()
            .ToListAsync(cancellationToken);

        var result = new Dictionary<Guid, FormulaContent>();
        foreach (var id in owned)
            result.Add(id, await data.GetFormulaAsync(id, cancellationToken));
        return result;
    }
}
