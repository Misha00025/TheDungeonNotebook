using Microsoft.EntityFrameworkCore;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Persistence;

public sealed class EfSkillFormulaReferenceReader(CampaignDbContext db, IContentStore content) : ISkillFormulaReferenceReader
{
    public async Task<bool> IsFormulaReferencedAsync(
        int campaignId, Guid formulaId, CancellationToken cancellationToken)
    {
        var owners = await db.SkillDefinitions.AsNoTracking()
            .Where(x => x.CampaignId == campaignId)
            .Select(x => x.Id)
            .ToArrayAsync(cancellationToken);
        if (owners.Length == 0) return false;
        IReadOnlyList<ContentEnvelope<CatalogContent>> contents;
        try
        {
            contents = await content.GetManyAsync<CatalogContent>(
                SkillCatalog.ContentsCollection, campaignId, owners, cancellationToken);
        }
        catch (ContentStoreException)
        {
            throw new SheetStoreException(unavailable: true);
        }
        var expected = owners.ToHashSet();
        var found = new HashSet<Guid>();
        foreach (var envelope in contents)
        {
            if (!expected.Contains(envelope.ResourceId) || !found.Add(envelope.ResourceId))
                throw new SheetStoreException(unavailable: false);
            if (envelope.Data.SkillActivation?.Modifiers.Any(modifier => modifier.FormulaId == formulaId) == true)
                return true;
        }
        if (found.Count != expected.Count) throw new SheetStoreException(unavailable: true);
        return false;
    }
}
