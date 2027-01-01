using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Computation;

namespace Tdn.Campaigns.Sheets;

public sealed class FormulaApplicationService(
    ICampaignDefinitionReadAccess readAccess,
    ICampaignAccess campaignAccess,
    ICampaignDefinitionStore definitions,
    ITemplateDataStore templateData,
    IFormulaDataStore data,
    ISkillFormulaReferenceReader skillReferences)
{
    public async Task<NamedListPage<FormulaMetadata>> ListAsync(
        Subject? subject, int campaignId, NamedListQuery query, CancellationToken ct)
    {
        await readAccess.EnsureReadAsync(subject, campaignId, ct);
        return await definitions.ListFormulaMetadataAsync(campaignId, NamedListSelection.Normalize(query), ct);
    }

    public async Task<FormulaResult> GetAsync(Subject? subject, int campaignId, Guid id, CancellationToken ct)
    {
        await readAccess.EnsureReadAsync(subject, campaignId, ct);
        var metadata = await definitions.GetFormulaMetadataAsync(campaignId, id, ct) ?? throw NotFound();
        return new FormulaResult(metadata, await data.GetFormulaAsync(id, ct));
    }

    public async Task<FormulaResult> CreateAsync(
        Subject? subject, int campaignId, string? name, FormulaContent? content, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        var id = Guid.NewGuid();
        var inserted = false;
        try
        {
            return await definitions.WithCampaignGuardAsync(campaignId, false, async (tx, lockCt) =>
            {
                await NamedResourceRules.RequireAdminAsync(campaignAccess, subject, campaignId, lockCt);
                NamedResourceRules.RequireName(name);
                var validated = NamedResourceRules.ValidateDomain(
                    () => FormulaRules.Validate(content?.Expression, content?.Parameters));
                await data.InsertFormulaAsync(id, validated, lockCt);
                inserted = true;
                var metadata = new FormulaMetadata { Id = id, CampaignId = campaignId, Name = name! };
                tx.AddFormula(metadata);
                return new FormulaResult(metadata, validated);
            }, ct);
        }
        catch (Exception exception) when (
            inserted && exception is not CampaignStoreException { WriteOutcomeUnknown: true })
        {
            await CleanupInsertedAsync(id);
            throw;
        }
    }

    public Task<FormulaMetadata> PutMetadataAsync(
        Subject? subject, int campaignId, Guid id, FormulaMetadataChange change, CancellationToken ct) =>
        ChangeMetadataAsync(subject, campaignId, id, change, true, ct);

    public Task<FormulaMetadata> PatchMetadataAsync(
        Subject? subject, int campaignId, Guid id, FormulaMetadataChange change, CancellationToken ct) =>
        ChangeMetadataAsync(subject, campaignId, id, change, false, ct);

    private async Task<FormulaMetadata> ChangeMetadataAsync(
        Subject? subject, int campaignId, Guid id, FormulaMetadataChange change, bool replace, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        return await definitions.WithCampaignGuardAsync(campaignId, false, async (tx, lockCt) =>
        {
            await NamedResourceRules.RequireAdminAsync(campaignAccess, subject, campaignId, lockCt);
            if (replace && change.Name is null) throw NamedResourceRules.Invalid("name is required.");
            if (change.Name is not null) NamedResourceRules.RequireName(change.Name);
            if (!(await tx.LockFormulasAsync(campaignId, [id], lockCt)).Contains(id)) throw NotFound();
            var metadata = await tx.GetFormulaMetadataAsync(campaignId, id, lockCt) ?? throw NotFound();
            if (change.Name is not null) metadata.Name = change.Name;
            return metadata;
        }, ct);
    }

    public Task<FormulaContent> PutDataAsync(
        Subject? subject, int campaignId, Guid id, FormulaDataChange change, CancellationToken ct) =>
        ChangeDataAsync(subject, campaignId, id, change, true, ct);

    public Task<FormulaContent> PatchDataAsync(
        Subject? subject, int campaignId, Guid id, FormulaDataChange change, CancellationToken ct) =>
        ChangeDataAsync(subject, campaignId, id, change, false, ct);

    private async Task<FormulaContent> ChangeDataAsync(
        Subject? subject, int campaignId, Guid id, FormulaDataChange change, bool replace, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        return await definitions.WithCampaignGuardAsync(campaignId, false, async (tx, lockCt) =>
        {
            await NamedResourceRules.RequireAdminAsync(campaignAccess, subject, campaignId, lockCt);
            if (replace && (change.Expression is null || change.Parameters is null))
                throw NamedResourceRules.Invalid("expression and parameters are required.");
            if (!(await tx.LockFormulasAsync(campaignId, [id], lockCt)).Contains(id)) throw NotFound();
            var current = await data.GetFormulaAsync(id, lockCt);
            if (change.Expression is null && change.Parameters is null) return current;
            var updated = NamedResourceRules.ValidateDomain(
                () => FormulaRules.Validate(change.Expression ?? current.Expression, change.Parameters ?? current.Parameters));
            await data.SetFormulaAsync(id, updated, lockCt);
            return updated;
        }, ct);
    }

    public async Task DeleteAsync(Subject? subject, int campaignId, Guid id, CancellationToken ct)
    {
        NamedResourceRules.RequireSubject(subject);
        await definitions.WithCampaignGuardAsync(campaignId, false, async (tx, lockCt) =>
        {
            await NamedResourceRules.RequireAdminAsync(campaignAccess, subject, campaignId, lockCt);
            if (!await tx.LockTemplateAsync(campaignId, false, lockCt)) throw NotFound();
            if (!(await tx.LockFormulasAsync(campaignId, [id], lockCt)).Contains(id)) throw NotFound();
            var template = await templateData.GetTemplateAsync(campaignId, lockCt);
            if (template.VirtualFields.Any(x => x.FormulaId == id) ||
                await skillReferences.IsFormulaReferencedAsync(campaignId, id, lockCt))
                throw new ApplicationFailureException(
                    ApplicationFailureCategory.Conflict, "formula_in_use", "The formula is referenced by a live definition.");
            var metadata = await tx.GetFormulaMetadataAsync(campaignId, id, lockCt) ?? throw NotFound();
            tx.RemoveFormula(metadata);
            return true;
        }, ct);
        await PostCommitCleanup.TryAsync(token => data.DeleteFormulaAsync(id, token));
    }

    private async Task CleanupInsertedAsync(Guid id) =>
        await PostCommitCleanup.TryAsync(token => data.DeleteFormulaAsync(id, token));

    private static ApplicationFailureException NotFound() =>
        new(ApplicationFailureCategory.NotFound, "not_found", "The requested resource was not found.");
}
