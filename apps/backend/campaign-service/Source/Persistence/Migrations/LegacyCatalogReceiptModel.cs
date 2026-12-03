namespace Tdn.Campaigns.Catalog;

internal sealed class CatalogAdditionReceipt<TCatalog> where TCatalog : ICatalogType
{
    public int CampaignId { get; set; }
    public Guid CharacterId { get; set; }
    public Guid RequestId { get; set; }
    public Guid EntryId { get; set; }
    public Guid CatalogEntryId { get; set; }
}
