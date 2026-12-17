using System.Data.Common;
using System.Text.Json;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Operations;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Sheets;

public sealed class BestiaryService(
    IBestiaryResourceStore resources,
    SheetService sheets,
    IContentStore content,
    RedisOperationExecutor operations)
{
    private const string Collection = "bestiarySheets";

    public async Task<IReadOnlyList<BestiaryCreatureDto>> ListAsync(Subject? subject, int campaignId, CancellationToken ct)
    {
        await sheets.EnsureBestiaryAdminAsync(subject, campaignId, ct);
        return (await resources.ListCreaturesAsync(campaignId, ct)).Select(ToDto).ToArray();
    }

    public async Task<BestiaryCreatureDto> GetAsync(Subject? subject, int campaignId, Guid id, CancellationToken ct)
    {
        await sheets.EnsureBestiaryAdminAsync(subject, campaignId, ct);
        return ToDto(await RequireCreature(campaignId, id, ct));
    }

    public async Task<(BestiaryCreatureDto Result, bool Created)> CreateAsync(Subject? subject, int campaignId, BestiaryCreateRequest request, CancellationToken ct)
    {
        await sheets.EnsureBestiaryAdminAsync(subject, campaignId, ct);
        RequireName(request.Name);
        if (request.RequestId is not { } requestId || requestId == Guid.Empty) throw BadRequest("invalid_request_id", "A non-empty requestId is required.");
        await sheets.GetTemplateDocumentAsync(campaignId, ct);
        var result = await operations.ExecuteAsync("bestiary.creatures.create", campaignId, subject!, requestId,
            CanonicalJsonFingerprint.Compute(JsonSerializer.SerializeToElement(new { request.Name })),
            async (id, ensureLease, token) =>
            {
                try
                {
                    var created = await sheets.PublishResourceCreationAsync(
                        campaignId,
                        new CharacterCreationCommand(requestId, request.Name!, Importance.Background),
                        id,
                        Collection,
                        () => new BestiaryCreature { Id = id, CampaignId = campaignId, Name = request.Name! },
                        (creature, cancellationToken) => resources.CreateCreatureAsync(creature, cancellationToken),
                        ensureLease,
                        token);
                    return ToDto(created as BestiaryCreature ?? throw new InvalidOperationException());
                }
                catch (Exception exception) when (exception is DbException or Microsoft.EntityFrameworkCore.DbUpdateException or CampaignStoreException)
                {
                    throw new DomainException(503, "publication_outcome_unknown", "The metadata publication outcome could not be confirmed.", id, requestId);
                }
            }, ct);
        return (result, true);
    }

    public async Task<BestiaryCreatureDto> RenameAsync(Subject? subject, int campaignId, Guid id, BestiaryRenameRequest request, CancellationToken ct)
    {
        await sheets.EnsureBestiaryAdminAsync(subject, campaignId, ct);
        RequireName(request.Name);
        if (request.ExpectedRevision is not > 0) throw BadRequest("invalid_revision", "expectedRevision must be at least 1.");
        var current = await RequireCreature(campaignId, id, ct);
        if (!await resources.RenameCreatureAsync(campaignId, id, request.Name!, request.ExpectedRevision.Value, ct))
        {
            if (await resources.GetCreatureAsync(campaignId, id, ct) is null) throw NotFound();
            throw new DomainException(409, "revision_conflict", "The resource revision no longer matches.", id);
        }
        return new BestiaryCreatureDto(current.Id, current.CampaignId, request.Name!, request.ExpectedRevision.Value + 1);
    }

    public async Task<BestiarySheetEnvelope> GetSheetAsync(Subject? subject, int campaignId, Guid id, CancellationToken ct)
    {
        await sheets.EnsureBestiaryAdminAsync(subject, campaignId, ct);
        await RequireCreature(campaignId, id, ct);
        var sheet = await sheets.GetSheetDocumentAsync(Collection, campaignId, id, ct);
        var template = await sheets.GetTemplateDocumentAsync(campaignId, ct);
        return ProjectSheet(sheet, template);
    }

    private static BestiarySheetEnvelope ProjectSheet(ContentEnvelope<CharacterSheet> sheet, ContentEnvelope<TemplateContent> template)
    {
        var effective = SheetService.ResolveEffectiveBaseValues(template.Data, sheet.Data);
        var fields = effective.Select(field =>
        {
            var value = sheet.Data.BaseValues.SingleOrDefault(x => x.BaseFieldId == field.Id);
            var range = sheet.Data.BaseRanges?.SingleOrDefault(x => x.BaseFieldId == field.Id);
            BestiaryRule? rule = value is not null
                ? new BestiaryRule(value.Value.Clone(), null)
                : range is not null
                    ? new BestiaryRule(null, new BaseRangeInput(range.Min.Clone(), range.Max.Clone()))
                    : null;
            var compatible = value is not null && field.IsExplicit;
            var rangeCompatible = range is not null && range.TypeRevision == field.TypeRevision && range.ValueType == field.ValueType && (field.ValueType is ValueType.Integer or ValueType.Number);
            return new BestiaryEffectiveField(field.Id, field.Key, field.Title, field.Description, field.ValueType, field.TypeRevision, field.Options,
                compatible ? value!.Value.Clone() : field.EffectiveValue.Clone(), compatible, rule,
                rule is null ? "unset" : compatible || rangeCompatible ? "compatible" : "incompatible");
        }).ToArray();
        var activeIds = template.Data.BaseFields.Select(x => x.Id).ToHashSet();
        var unavailable = sheet.Data.BaseValues.Where(x => !activeIds.Contains(x.BaseFieldId)).Select(x => new BestiaryUnavailableRule(x.BaseFieldId, new BestiaryRule(x.Value.Clone(), null)))
            .Concat((sheet.Data.BaseRanges ?? []).Where(x => !activeIds.Contains(x.BaseFieldId)).Select(x => new BestiaryUnavailableRule(x.BaseFieldId, new BestiaryRule(null, new BaseRangeInput(x.Min.Clone(), x.Max.Clone())))))
            .ToArray();
        return new(sheet.ContentRevision, template.ContentRevision, sheet.Data.Description, fields, unavailable);
    }

    public async Task<CharacterContentEnvelope> GetContentAsync(Subject? subject, int campaignId, Guid id, CancellationToken ct)
    {
        return await sheets.GetSheetBodyAsync(Collection, campaignId, id,
            () => AuthorizeAsync(subject, campaignId, id, ct), ct);
    }

    public async Task<CharacterContentEnvelope> PutContentAsync(Subject? subject, int campaignId, Guid id, CharacterContentRequest request, CancellationToken ct)
    {
        return await sheets.UpdateSheetBodyAsync(Collection, campaignId, id, request,
            () => AuthorizeAsync(subject, campaignId, id, ct), ct);
    }

    public async Task<CharacterContentEnvelope> DeleteContentAsync(Subject? subject, int campaignId, Guid id, long revision, CancellationToken ct)
    {
        return await sheets.DeleteSheetBodyAsync(Collection, campaignId, id, revision,
            () => AuthorizeAsync(subject, campaignId, id, ct), ct);
    }

    public async Task<BestiarySheetEnvelope> SetFieldAsync(Subject? subject, int campaignId, Guid id, Guid fieldId, BestiaryFieldRequest request, CancellationToken ct)
    {
        await AuthorizeAsync(subject, campaignId, id, ct);
        if (request.ExpectedRevision is not > 0) throw BadRequest("invalid_revision", "expectedRevision must be at least 1.");
        if ((request.Range is null) == (request.Value.ValueKind == JsonValueKind.Undefined)) throw BadRequest("invalid_value", "Specify exactly one of value or range.");
        if (request.Range is null)
        {
            var result = await sheets.SetSheetBaseValueAsync(Collection, campaignId, id, fieldId, request.ExpectedRevision.Value, request.Value, () => Task.CompletedTask, ct);
            return ProjectSheet(result.Sheet, result.Template);
        }

        var template = await sheets.GetTemplateDocumentAsync(campaignId, ct);
        var field = template.Data.BaseFields.SingleOrDefault(x => x.Id == fieldId) ?? throw NotFound();
        var current = await sheets.GetSheetDocumentAsync(Collection, campaignId, id, ct);
        if (current.ContentRevision != request.ExpectedRevision) throw new DomainException(409, "content_revision_conflict", "The content revision no longer matches.", id);
        var range = request.Range ?? throw BadRequest("invalid_range", "range is required.");
        ValidateRange(field.ValueType, range);
        var updated = current.Data with
        {
            BaseValues = current.Data.BaseValues.Where(x => x.BaseFieldId != fieldId).ToArray(),
            BaseRanges = (current.Data.BaseRanges ?? []).Where(x => x.BaseFieldId != fieldId).Append(new SavedBaseRange(fieldId, field.TypeRevision, field.ValueType, range.Min.Clone(), range.Max.Clone())).ToArray()
        };
        var updatedSheet = await sheets.ReplaceSheetDocumentAsync(Collection, campaignId, id, current.ContentRevision, updated, ct)
            ?? throw new DomainException(409, "content_revision_conflict", "The content revision no longer matches.", id);
        return ProjectSheet(updatedSheet, template);
    }

    public async Task<BestiarySheetEnvelope> DeleteFieldAsync(Subject? subject, int campaignId, Guid id, Guid fieldId, long revision, CancellationToken ct)
    {
        await AuthorizeAsync(subject, campaignId, id, ct);
        if (revision < 1) throw BadRequest("invalid_revision", "expectedRevision must be at least 1.");
        var result = await sheets.DeleteSheetBaseValueAsync(Collection, campaignId, id, fieldId, revision, () => Task.CompletedTask, true, ct);
        return ProjectSheet(result.Sheet, result.Template);
    }

    public async Task DeleteAsync(Subject? subject, int campaignId, Guid id, long revision, CancellationToken ct)
    {
        await CharacterDeletionService.DeleteResourceAsync(
            campaignId,
            id,
            revision,
            () => sheets.EnsureBestiaryAdminAsync(subject, campaignId, ct),
            async () => (await resources.GetCreatureAsync(campaignId, id, ct))?.MetadataRevision,
            cleanup => resources.DeleteCreatureAsync(campaignId, id, revision, cleanup, ct),
            async () =>
            {
                await CharacterDeletionService.DeleteOwnedContentAsync(content, Collection, campaignId, id, ct);
                await CharacterDeletionService.DeleteOwnedContentAsync(content, "bestiaryItemGroups", campaignId, id, ct);
                await CharacterDeletionService.DeleteOwnedContentAsync(content, "bestiarySkillGroups", campaignId, id, ct);
            },
            "creature",
            ct);
    }

    private async Task AuthorizeAsync(Subject? subject, int campaignId, Guid id, CancellationToken ct)
    {
        await sheets.EnsureBestiaryAdminAsync(subject, campaignId, ct);
        await RequireCreature(campaignId, id, ct);
    }

    private async Task<BestiaryCreature> RequireCreature(int campaignId, Guid id, CancellationToken ct) =>
        await resources.GetCreatureAsync(campaignId, id, ct) ?? throw NotFound();

    private static void ValidateRange(ValueType type, BaseRangeInput range)
    {
        if (type == ValueType.Integer)
        {
            if (range.Min.ValueKind != JsonValueKind.Number || range.Max.ValueKind != JsonValueKind.Number ||
                !range.Min.TryGetInt64(out var min) || !range.Max.TryGetInt64(out var max) || min > max)
                throw BadRequest("invalid_range", "Integer ranges require ordered signed int64 bounds.");
        }
        else if (type == ValueType.Number)
        {
            if (range.Min.ValueKind != JsonValueKind.Number || range.Max.ValueKind != JsonValueKind.Number ||
                !range.Min.TryGetDouble(out var min) || !range.Max.TryGetDouble(out var max) || !double.IsFinite(min) || !double.IsFinite(max) || min > max)
                throw BadRequest("invalid_range", "Number ranges require ordered finite bounds.");
        }
        else throw BadRequest("invalid_range", "Ranges are only valid for Integer and Number fields.");
    }

    private static void RequireName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) throw BadRequest("invalid_name", "A non-whitespace name is required.");
    }
    private static BestiaryCreatureDto ToDto(BestiaryCreature creature) => new(creature.Id, creature.CampaignId, creature.Name, creature.MetadataRevision);
    private static DomainException NotFound() => new(404, "not_found", "The requested resource was not found.");
    private static DomainException BadRequest(string code, string message) => new(400, code, message);
}
