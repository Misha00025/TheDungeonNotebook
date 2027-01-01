using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Computation;

namespace Tdn.Campaigns.Sheets;

public sealed class TemplateApplicationService(
    ICampaignDefinitionReadAccess readAccess,
    ICampaignAccess campaignAccess,
    ICampaignDefinitionStore definitions,
    ITemplateDataStore data,
    IFormulaReader formulas)
{
    public async Task<TemplateResult> GetAsync(Subject? subject, int campaignId, CancellationToken ct)
    {
        await readAccess.EnsureReadAsync(subject, campaignId, ct);
        var metadata = await definitions.GetTemplateMetadataAsync(campaignId, ct) ?? throw NotFound();
        return new TemplateResult(metadata, await data.GetTemplateAsync(campaignId, ct));
    }

    public Task<TemplateMetadata> PutMetadataAsync(Subject? subject, int campaignId, TemplateMetadataChange change, CancellationToken ct) =>
        ChangeMetadataAsync(subject, campaignId, change, true, ct);

    public Task<TemplateMetadata> PatchMetadataAsync(Subject? subject, int campaignId, TemplateMetadataChange change, CancellationToken ct) =>
        ChangeMetadataAsync(subject, campaignId, change, false, ct);

    private async Task<TemplateMetadata> ChangeMetadataAsync(
        Subject? subject, int campaignId, TemplateMetadataChange change, bool replace, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        return await definitions.WithCampaignGuardAsync(campaignId, false, async (tx, lockCt) =>
        {
            await NamedResourceRules.RequireAdminAsync(campaignAccess, subject, campaignId, lockCt);
            if (replace && (change.Name is null || change.Description is null))
                throw NamedResourceRules.Invalid("name and description are required.");
            if (change.Name is not null) NamedResourceRules.RequireName(change.Name);
            if (!await tx.LockTemplateAsync(campaignId, true, lockCt)) throw NotFound();
            var metadata = await tx.GetTemplateMetadataAsync(campaignId, lockCt) ?? throw NotFound();
            if (change.Name is not null) metadata.Name = change.Name;
            if (change.Description is not null) metadata.Description = change.Description;
            return metadata;
        }, ct);
    }

    public Task<TemplateData> PutDataAsync(Subject? subject, int campaignId, TemplateDataChange change, CancellationToken ct) =>
        ChangeDataAsync(subject, campaignId, change, true, ct);

    public Task<TemplateData> PatchDataAsync(Subject? subject, int campaignId, TemplateDataChange change, CancellationToken ct) =>
        ChangeDataAsync(subject, campaignId, change, false, ct);

    private async Task<TemplateData> ChangeDataAsync(
        Subject? subject, int campaignId, TemplateDataChange change, bool replace, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        return await definitions.WithCampaignGuardAsync(campaignId, false, async (tx, lockCt) =>
        {
            await NamedResourceRules.RequireAdminAsync(campaignAccess, subject, campaignId, lockCt);
            if (replace && (change.BaseFields is null || change.VirtualFields is null))
                throw NamedResourceRules.Invalid("baseFields and virtualFields are required.");
            if (!await tx.LockTemplateAsync(campaignId, true, lockCt)) throw NotFound();
            var current = await data.GetTemplateAsync(campaignId, lockCt);
            if (change.BaseFields is null && change.VirtualFields is null) return current;

            var plan = NamedResourceRules.ValidateDomain(() => current.PlanVirtualChange(change.VirtualFields));
            var owned = plan.LockIds.Length == 0
                ? (IReadOnlySet<Guid>)new HashSet<Guid>()
                : await tx.LockFormulasAsync(campaignId, plan.LockIds, lockCt);
            var readIds = plan.ReadIds.Where(owned.Contains).ToArray();
            IReadOnlyDictionary<Guid, FormulaContent> formulaData = readIds.Length == 0
                ? new Dictionary<Guid, FormulaContent>()
                : await formulas.ReadAsync(campaignId, readIds, lockCt);
            var proposed = NamedResourceRules.ValidateDomain(
                () => current.Change(change.BaseFields, change.VirtualFields, formulaData));
            await data.SetTemplateAsync(campaignId, proposed, lockCt);
            return proposed;
        }, ct);
    }

    private static ApplicationFailureException NotFound() =>
        new(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");
}
