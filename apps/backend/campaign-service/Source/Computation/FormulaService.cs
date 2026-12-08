using System.Data.Common;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Operations;
using Tdn.Campaigns.Catalog;

namespace Tdn.Campaigns.Computation;

public sealed class FormulaService(
    IResourceStore resources,
    IContentStore content,
    SheetService sheets,
    RedisOperationExecutor? operations = null)
{
    private const string Collection = "formulaContents";
    private const string OperationScope = "formulas.create";

    public async Task<IReadOnlyList<FormulaMetadataDto>> ListAsync(Subject? subject, int campaignId, CancellationToken cancellationToken)
    {
        await sheets.EnsureDefinitionsReadAsync(subject, campaignId, cancellationToken);
        return (await resources.ListFormulasAsync(campaignId, cancellationToken)).Select(ToDto).ToArray();
    }

    public async Task<FormulaMetadataDto> GetAsync(Subject? subject, int campaignId, Guid formulaId, CancellationToken cancellationToken)
    {
        await sheets.EnsureDefinitionsReadAsync(subject, campaignId, cancellationToken);
        return ToDto(await RequireFormula(campaignId, formulaId, cancellationToken));
    }

    public async Task<FormulaContentEnvelope> GetContentAsync(Subject? subject, int campaignId, Guid formulaId, CancellationToken cancellationToken)
    {
        await sheets.EnsureDefinitionsReadAsync(subject, campaignId, cancellationToken);
        await RequireFormula(campaignId, formulaId, cancellationToken);
        return await ReadContent(campaignId, formulaId, cancellationToken);
    }

    public async Task<FormulaCreateDto> CreateAsync(Subject? subject, int campaignId, FormulaCreateRequest request, CancellationToken cancellationToken)
    {
        var acceptedSubject = await sheets.RequireAdminSubjectAsync(subject, campaignId, cancellationToken);
        ValidateName(request.Name);
        var requestId = request.RequestId is { } value && value != Guid.Empty ? value : throw BadRequest("invalid_request", "A non-empty requestId is required.");
        var command = new FormulaCreationCommand(requestId, request.Name!, Validate(request.Expression, request.Parameters));
        var fingerprint = Fingerprint(command);
        var operationExecutor = operations ?? throw new InvalidOperationException("The Redis operation executor is required for formula creation.");
        return await operationExecutor.ExecuteAsync(
            OperationScope,
            campaignId,
            acceptedSubject,
            requestId,
            fingerprint,
            (resourceId, ensureLeaseAsync, token) => PublishCreationAsync(campaignId, command, resourceId, ensureLeaseAsync, token),
            cancellationToken);
    }

    private async Task<FormulaCreateDto> PublishCreationAsync(
        int campaignId,
        FormulaCreationCommand command,
        Guid resourceId,
        Func<CancellationToken, Task> ensureLeaseAsync,
        CancellationToken cancellationToken)
    {
        await ensureLeaseAsync(cancellationToken);
        ContentEnvelope<FormulaContent> prepared;
        try
        {
            prepared = await content.CreateAsync(Collection, campaignId, resourceId, command.Content, cancellationToken);
        }
        catch (ContentAlreadyPreparedException)
        {
            throw new DomainException(503, "publication_outcome_unknown", "The formula creation outcome could not be confirmed.", resourceId, command.RequestId);
        }
        await ensureLeaseAsync(cancellationToken);
        try
        {
            var metadata = await resources.CreateFormulaAsync(new FormulaMetadata { Id = resourceId, CampaignId = campaignId, Name = command.Name }, cancellationToken);
            var dto = ToDto(metadata);
            return new FormulaCreateDto(dto.Id, dto.Key, dto.CampaignId, dto.Name, dto.MetadataRevision, prepared.ContentRevision);
        }
        catch (DuplicateResourceException)
        {
            throw new DomainException(409, "already_published", "The resource has already been published.", resourceId, command.RequestId);
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception exception) when (exception is DbException or DbUpdateException or ResourceStoreException or CampaignStoreException)
        {
            throw new DomainException(503, "publication_outcome_unknown", "The metadata publication outcome could not be confirmed.", resourceId, command.RequestId);
        }
    }

    public async Task<FormulaMetadataDto> RenameAsync(Subject? subject, int campaignId, Guid formulaId, FormulaMetadataUpdateRequest request, CancellationToken cancellationToken)
    {
        await sheets.EnsureAdminAsync(subject, campaignId, cancellationToken);
        ValidateName(request.Name);
        var expected = RequireRevision(request.ExpectedRevision);
        var current = await RequireFormula(campaignId, formulaId, cancellationToken);
        if (!await resources.RenameFormulaAsync(campaignId, formulaId, request.Name!, expected, cancellationToken))
        {
            if (await resources.GetFormulaAsync(campaignId, formulaId, cancellationToken) is null) throw NotFound();
            throw RevisionConflict(formulaId);
        }
        return new FormulaMetadataDto(current.Id, current.Id.ToString("N"), current.CampaignId, request.Name!, expected + 1);
    }

    public async Task DeleteAsync(Subject? subject, int campaignId, Guid formulaId, long expectedRevision, CancellationToken cancellationToken)
    {
        await sheets.EnsureAdminAsync(subject, campaignId, cancellationToken);
        var expected = expectedRevision > 0 ? expectedRevision : throw BadRequest("invalid_revision", "expectedRevision must be at least 1.");
        try
        {
            await resources.WithFormulaLocksAsync(campaignId, [formulaId], async () =>
            {
                var metadata = await RequireFormula(campaignId, formulaId, cancellationToken);
                if (metadata.MetadataRevision != expected) throw RevisionConflict(formulaId);

                var template = await sheets.GetTemplateDocumentAsync(campaignId, cancellationToken);
                if (template.Data.VirtualFields.Any(x => x.FormulaId == formulaId))
                    throw FormulaInUse(formulaId);
                IReadOnlyList<ContentEnvelope<CatalogContent>> skillDefinitions;
                try { skillDefinitions = await content.ListAsync<CatalogContent>("skillContents", campaignId, cancellationToken); }
                catch (ContentStoreException exception) when (!exception.WriteOutcomeUnknown)
                {
                    throw new DomainException(503, "content_unavailable", "Skill definitions could not be checked for formula references.", formulaId);
                }
                if (skillDefinitions.Any(x => x.Data.SkillActivation?.Modifiers.Any(m => m.FormulaId == formulaId) == true))
                    throw FormulaInUse(formulaId);
                foreach (var character in await resources.ListCharactersAsync(campaignId, cancellationToken))
                {
                    var sheet = await content.GetAsync<CharacterSheet>("characterSheets", campaignId, character.Id, cancellationToken);
                    if (sheet?.Data.CustomVirtualFields.Any(x => x.FormulaId == formulaId) == true)
                        throw FormulaInUse(formulaId);
                }

                await DeleteContentAsync(campaignId, formulaId, cancellationToken);
                if (!await resources.DeleteFormulaAsync(campaignId, formulaId, expected, cancellationToken))
                {
                    if (await resources.GetFormulaAsync(campaignId, formulaId, cancellationToken) is null) throw NotFound();
                    throw RevisionConflict(formulaId);
                }
                return true;
            }, cancellationToken);
        }
        catch (OperationCanceledException) { throw; }
        catch (DomainException) { throw; }
        catch (Exception exception) when (exception is DbException or DbUpdateException or ResourceStoreException or CampaignStoreException ||
                                          exception is ContentStoreException { WriteOutcomeUnknown: true })
        {
            throw new DomainException(503, "deletion_outcome_unknown", "The formula deletion outcome could not be confirmed.", formulaId);
        }
    }

    public async Task<FormulaContentEnvelope> UpdateContentAsync(Subject? subject, int campaignId, Guid formulaId, FormulaContentUpdateRequest request, CancellationToken cancellationToken)
    {
        await sheets.EnsureAdminAsync(subject, campaignId, cancellationToken);
        var expected = RequireRevision(request.ExpectedRevision);
        await RequireFormula(campaignId, formulaId, cancellationToken);
        var data = Validate(request.Expression, request.Parameters);
        var current = await ReadContent(campaignId, formulaId, cancellationToken);
        if (current.ContentRevision != expected) throw RevisionConflict(formulaId, "content_revision_conflict");
        var result = await content.ReplaceAsync(Collection, campaignId, formulaId, expected, data, cancellationToken);
        return result is null ? throw RevisionConflict(formulaId, "content_revision_conflict") : ToEnvelope(result);
    }

    public static FormulaContent Validate(string? expression, string[]? parameters)
    {
        if (string.IsNullOrWhiteSpace(expression) || parameters is null || parameters.Any(string.IsNullOrWhiteSpace) || parameters.Distinct(StringComparer.Ordinal).Count() != parameters.Length)
            throw BadRequest("invalid_formula", "Expression and unique non-empty parameter names are required.");
        try
        {
            var prepared = ExpressionAdapter.Prepare(expression);
            var declared = parameters.ToHashSet(StringComparer.Ordinal);
            if (prepared.ParameterNames.Any(name => !declared.Contains(name)))
                throw BadRequest("invalid_formula", "Every expression parameter must be declared.");
        }
        catch (DomainException) { throw; }
        catch (OperationCanceledException) { throw; }
        catch (Exception) { throw BadRequest("invalid_formula", "The formula expression is invalid."); }
        return new FormulaContent(expression, parameters.ToArray());
    }

    private async Task<FormulaMetadata> RequireFormula(int campaignId, Guid id, CancellationToken cancellationToken) =>
        await resources.GetFormulaAsync(campaignId, id, cancellationToken) ?? throw NotFound();

    private async Task<FormulaContentEnvelope> ReadContent(int campaignId, Guid id, CancellationToken cancellationToken)
    {
        var contentEnvelope = await content.GetAsync<FormulaContent>(Collection, campaignId, id, cancellationToken);
        return contentEnvelope is null ? throw new DomainException(503, "content_unavailable", "The content store does not contain the published resource.", id) : ToEnvelope(contentEnvelope);
    }

    private async Task DeleteContentAsync(int campaignId, Guid id, CancellationToken cancellationToken)
    {
        while (true)
        {
            var current = await content.GetAsync<FormulaContent>(Collection, campaignId, id, cancellationToken);
            if (current is null) return;
            if (await content.DeleteAsync(Collection, campaignId, id, current.ContentRevision, cancellationToken)) return;
        }
    }

    private static FormulaMetadataDto ToDto(FormulaMetadata metadata) => new(metadata.Id, metadata.Id.ToString("N"), metadata.CampaignId, metadata.Name, metadata.MetadataRevision);
    private static string Fingerprint(FormulaCreationCommand command)
    {
        var canonical = JsonSerializer.Serialize(new
        {
            command.Name,
            Expression = command.Content.Expression,
            Parameters = command.Content.Parameters
        });
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(canonical)));
    }
    private static FormulaContentEnvelope ToEnvelope(ContentEnvelope<FormulaContent> envelope) => new(envelope.CampaignId, envelope.ResourceId, envelope.ContentRevision, envelope.Data);
    private static void ValidateName(string? name) { if (string.IsNullOrWhiteSpace(name)) throw BadRequest("invalid_name", "A non-whitespace name is required."); }
    private static long RequireRevision(long? revision) => revision is > 0 ? revision.Value : throw BadRequest("invalid_revision", "expectedRevision must be at least 1.");
    private static DomainException BadRequest(string code, string message) => new(400, code, message);
    private static DomainException NotFound() => new(404, "not_found", "The requested resource was not found.");
    private static DomainException RevisionConflict(Guid id, string code = "revision_conflict") => new(409, code, "The resource revision no longer matches.", id);
    private static DomainException FormulaInUse(Guid id) => new(409, "formula_in_use", "The formula is still referenced by definitions.", id);

    private sealed record FormulaCreationCommand(Guid RequestId, string Name, FormulaContent Content);
}
