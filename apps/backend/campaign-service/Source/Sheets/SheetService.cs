using System.Data.Common;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Configuration;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Sheets;

public sealed class SheetService(
    ICampaignAccess campaignService,
    IResourceStore resources,
    IContentStore content,
    IOptions<SheetOptions> options,
    ICampaignDefinitionReadAccess definitionReadAccess)
{
    private const string TemplateCollection = "campaignTemplates";
    private static readonly Guid TemplateResourceId = Guid.Empty;
    private const string CharacterCollection = "characterSheets";

    public async Task<TemplateMetadataDto> GetTemplateAsync(Subject? subject, int campaignId, CancellationToken cancellationToken)
    {
        await RequireDefinitionsReadAsync(subject, campaignId, cancellationToken);
        var template = await RequireTemplateAsync(campaignId, cancellationToken);
        return ToDto(template);
    }

    public async Task<TemplateMetadataDto> RenameTemplateAsync(Subject? subject, int campaignId, TemplateRenameRequest request, CancellationToken cancellationToken)
    {
        await RequireAdminAsync(subject, campaignId, cancellationToken);
        RequireName(request.Name);
        var expected = RequireRevision(request.ExpectedRevision);
        var template = await RequireTemplateAsync(campaignId, cancellationToken);
        if (!await resources.RenameTemplateAsync(campaignId, request.Name!, expected, cancellationToken))
        {
            if (await resources.GetTemplateAsync(campaignId, cancellationToken) is null)
                throw NotFound();
            throw RevisionConflict(campaignId);
        }
        return new TemplateMetadataDto(template.CampaignId, request.Name!, expected + 1);
    }

    public async Task<TemplateContentEnvelope> GetTemplateContentAsync(Subject? subject, int campaignId, CancellationToken cancellationToken)
    {
        await RequireDefinitionsReadAsync(subject, campaignId, cancellationToken);
        var envelope = await GetTemplateDocumentAsync(campaignId, cancellationToken);
        return new TemplateContentEnvelope(envelope.CampaignId, envelope.ContentRevision, envelope.Data);
    }

    public async Task<TemplateContentEnvelope> UpdateTemplateContentAsync(Subject? subject, int campaignId, TemplateContentUpdateRequest request, CancellationToken cancellationToken)
    {
        await RequireAdminAsync(subject, campaignId, cancellationToken);
        var expected = RequireNonnegativeRevision(request.ExpectedRevision);
        if (request.Description is null || request.BaseFields is null)
            throw BadRequest("invalid_template", "description and baseFields are required.");
        var current = await GetTemplateDocumentAsync(campaignId, cancellationToken);
        if (current.ContentRevision != expected)
            throw TemplateContentRevisionConflict(campaignId);
        var updated = current.Data with { Description = request.Description, BaseFields = BuildFields(request.BaseFields, current.Data.BaseFields) };
        var result = await ReplaceTemplateDocumentAsync(campaignId, expected, updated, cancellationToken);
        return new TemplateContentEnvelope(result.CampaignId, result.ContentRevision, result.Data);
    }

    public async Task<IReadOnlyList<CharacterMetadataDto>> ListCharactersAsync(Subject? subject, int campaignId, CancellationToken cancellationToken)
    {
        var access = await campaignService.GetAccessAsync(subject, campaignId, cancellationToken);
        var characters = access.IsAdmin
            ? await resources.ListCharactersAsync(campaignId, cancellationToken)
            : await resources.ListCharactersForUserAsync(campaignId, access.Subject.Id, cancellationToken);
        return characters.Select(ToDto).ToArray();
    }

    public async Task<CharacterCreationCommand> PrepareCharacterCreationAsync(Subject? subject, int campaignId, CharacterCreateRequest request, CancellationToken cancellationToken)
    {
        await RequireAdminAsync(subject, campaignId, cancellationToken);
        RequireName(request.Name);
        var requestId = RequireRequestId(request.RequestId);
        var importance = request.Importance ?? ParseDefaultImportance();
        RequireImportance(importance);
        await RequireTemplateAsync(campaignId, cancellationToken);
        return new CharacterCreationCommand(requestId, request.Name!, importance);
    }

    public async Task<CharacterMetadataDto> PublishCharacterCreationAsync(int campaignId, CharacterCreationCommand command, Guid resourceId, Func<CancellationToken, Task> ensureLeaseAsync, CancellationToken cancellationToken)
    {
        var metadata = await PublishResourceCreationAsync(
            campaignId,
            command,
            resourceId,
            CharacterCollection,
            () => new CharacterMetadata { Id = resourceId, CampaignId = campaignId, Name = command.Name, Importance = command.Importance },
            resources.CreateCharacterAsync,
            ensureLeaseAsync,
            cancellationToken);
        return ToDto(metadata);
    }

    internal async Task<TResource> PublishResourceCreationAsync<TResource>(
        int campaignId,
        CharacterCreationCommand command,
        Guid resourceId,
        string collection,
        Func<TResource> createMetadata,
        Func<TResource, CancellationToken, Task<TResource>> publishMetadata,
        Func<CancellationToken, Task> ensureLeaseAsync,
        CancellationToken cancellationToken,
        CharacterSheet? initialSheet = null,
        Func<Guid, Func<CancellationToken, Task>, CancellationToken, Task>? prepareAsync = null) where TResource : class
    {
        var sheet = initialSheet ?? new CharacterSheet(string.Empty, []);
        await ensureLeaseAsync(cancellationToken);
        try
        {
            await content.CreateAsync(collection, campaignId, resourceId, sheet, cancellationToken);
        }
        catch (ContentAlreadyPreparedException)
        {
            throw new DomainException(503, "publication_outcome_unknown", "The resource creation outcome could not be confirmed.", resourceId, command.RequestId);
        }

        if (prepareAsync is not null)
            await prepareAsync(resourceId, ensureLeaseAsync, cancellationToken);
        await ensureLeaseAsync(cancellationToken);
        try
        {
            return await publishMetadata(createMetadata(), cancellationToken);
        }
        catch (DuplicateResourceException)
        {
            throw new DomainException(409, "already_published", "The resource has already been published.", resourceId, command.RequestId);
        }
        catch (Exception exception) when (IsSqlWriteFailure(exception))
        {
            throw new DomainException(503, "publication_outcome_unknown", "The metadata publication outcome could not be confirmed.", resourceId, command.RequestId);
        }
    }

    public async Task<Subject> RequireAdminSubjectAsync(Subject? subject, int campaignId, CancellationToken cancellationToken)
    {
        await RequireAdminAsync(subject, campaignId, cancellationToken);
        return subject!;
    }

    public async Task<CharacterMetadataDto> GetCharacterAsync(Subject? subject, int campaignId, Guid characterId, CancellationToken cancellationToken)
    {
        var (character, _) = await RequireCharacterAccessAsync(subject, campaignId, characterId, false, cancellationToken);
        return ToDto(character);
    }

    public async Task<ResourcePermissionsDto> GetCharacterPermissionsAsync(Subject? subject, int campaignId, Guid characterId, CancellationToken cancellationToken)
    {
        var result = await ResolveCharacterAccessAsync(subject, campaignId, characterId, cancellationToken);
        return new ResourcePermissionsDto(true, result.CanWrite, result.Access.IsAdmin);
    }

    public async Task<CharacterMetadataDto> UpdateCharacterAsync(Subject? subject, int campaignId, Guid characterId, CharacterUpdateRequest request, CancellationToken cancellationToken)
    {
        var expected = RequireRevision(request.ExpectedRevision);
        RequireName(request.Name);
        if (request.Importance is null)
            throw BadRequest("invalid_importance", "importance is required.");
        RequireImportance(request.Importance.Value);
        var (character, _) = await RequireCharacterAccessAsync(subject, campaignId, characterId, true, cancellationToken);
        if (!await resources.UpdateCharacterAsync(campaignId, characterId, request.Name!, request.Importance.Value, expected, cancellationToken))
        {
            if (await resources.GetCharacterAsync(campaignId, characterId, cancellationToken) is null)
                throw NotFound();
            throw RevisionConflict(characterId);
        }
        return new CharacterMetadataDto(character.Id, character.CampaignId, request.Name!, request.Importance.Value, expected + 1);
    }

    public async Task<CharacterSheetEnvelope> GetCharacterSheetAsync(Subject? subject, int campaignId, Guid characterId, CancellationToken cancellationToken)
    {
        var (character, _) = await RequireCharacterAccessAsync(subject, campaignId, characterId, false, cancellationToken);
        return await ReadEffectiveSheetAsync(campaignId, character, cancellationToken);
    }

    public async Task<ContentRevisionDto> UpdateCharacterDescriptionAsync(Subject? subject, int campaignId, Guid characterId, CharacterDescriptionRequest request, CancellationToken cancellationToken)
    {
        var expected = RequireRevision(request.ExpectedRevision);
        if (request.Description is null)
            throw BadRequest("invalid_description", "description is required.");
        await RequireCharacterAccessAsync(subject, campaignId, characterId, true, cancellationToken);
        var current = await GetCharacterDocumentAsync(campaignId, characterId, cancellationToken);
        if (current.ContentRevision != expected)
            throw RevisionConflict(characterId, "content_revision_conflict");
        var updated = current.Data with { Description = request.Description };
        var result = await content.ReplaceAsync(CharacterCollection, campaignId, characterId, expected, updated, cancellationToken);
        if (result is null)
            throw RevisionConflict(characterId, "content_revision_conflict");
        return new ContentRevisionDto(result.ContentRevision);
    }

    public async Task<CharacterContentEnvelope> GetCharacterContentAsync(Subject? subject, int campaignId, Guid characterId, CancellationToken cancellationToken)
    {
        return await GetSheetBodyAsync(CharacterCollection, campaignId, characterId,
            async () => { await RequireCharacterAccessAsync(subject, campaignId, characterId, false, cancellationToken); },
            cancellationToken);
    }

    public async Task<CharacterContentEnvelope> UpdateCharacterContentAsync(Subject? subject, int campaignId, Guid characterId, CharacterContentRequest request, CancellationToken cancellationToken)
    {
        return await UpdateSheetBodyAsync(CharacterCollection, campaignId, characterId, request,
            async () => { await RequireCharacterAccessAsync(subject, campaignId, characterId, true, cancellationToken); },
            cancellationToken);
    }

    public async Task<CharacterContentEnvelope> DeleteCharacterContentAsync(Subject? subject, int campaignId, Guid characterId, long expectedRevision, CancellationToken cancellationToken)
    {
        return await DeleteSheetBodyAsync(CharacterCollection, campaignId, characterId, expectedRevision,
            async () => { await RequireCharacterAccessAsync(subject, campaignId, characterId, true, cancellationToken); },
            cancellationToken);
    }

    public async Task<CharacterSheetEnvelope> SetBaseValueAsync(Subject? subject, int campaignId, Guid characterId, Guid fieldId, BaseValueRequest request, CancellationToken cancellationToken)
    {
        var expected = RequireRevision(request.ExpectedRevision);
        var character = await EnsureCharacterAccessAsync(subject, campaignId, characterId, true, cancellationToken);
        var result = await SetSheetBaseValueAsync(CharacterCollection, campaignId, characterId, fieldId, expected, request.Value,
            () => Task.CompletedTask, cancellationToken);
        return await BuildEffectiveSheetAsync(campaignId, character, result.Sheet, cancellationToken);
    }

    public async Task<CharacterSheetEnvelope> DeleteBaseValueAsync(Subject? subject, int campaignId, Guid characterId, Guid fieldId, long expectedRevision, CancellationToken cancellationToken)
    {
        var expected = RequireRevision(expectedRevision);
        var character = await EnsureCharacterAccessAsync(subject, campaignId, characterId, true, cancellationToken);
        var result = await DeleteSheetBaseValueAsync(CharacterCollection, campaignId, characterId, fieldId, expected,
            () => Task.CompletedTask, false, cancellationToken);
        return await BuildEffectiveSheetAsync(campaignId, character, result.Sheet, cancellationToken);
    }

    public async Task<IReadOnlyList<CharacterAssignmentDto>> ListAssignmentsAsync(Subject? subject, int campaignId, Guid characterId, CancellationToken cancellationToken)
    {
        await RequireAdminAsync(subject, campaignId, cancellationToken);
        await RequireCharacterAsync(campaignId, characterId, cancellationToken);
        return (await resources.ListAssignmentsAsync(campaignId, characterId, cancellationToken)).Select(ToDto).ToArray();
    }

    public async Task<(CharacterAssignmentDto Assignment, bool Created)> UpsertAssignmentAsync(Subject? subject, int campaignId, Guid characterId, int userId, AssignmentRequest request, CancellationToken cancellationToken)
    {
        await RequireAdminAsync(subject, campaignId, cancellationToken);
        await RequireCharacterAsync(campaignId, characterId, cancellationToken);
        if (!await resources.IsCampaignMemberAsync(campaignId, userId, cancellationToken))
            throw NotFound();
        if (request.CanWrite is null || request.ExpectedRevision is null || request.ExpectedRevision < 0)
            throw BadRequest("invalid_assignment", "canWrite and expectedRevision are required; expectedRevision must be nonnegative.");
        var result = await resources.UpsertAssignmentAsync(campaignId, characterId, userId, request.CanWrite.Value, request.ExpectedRevision.Value, cancellationToken);
        if (result.Revision is null)
        {
            if (request.ExpectedRevision.Value > 0 && !result.Exists)
                throw NotFound();
            throw new DomainException(409, request.ExpectedRevision.Value == 0 ? "assignment_already_exists" : "revision_conflict", "The assignment revision no longer matches.", characterId);
        }
        return (new CharacterAssignmentDto(campaignId, characterId, userId, request.CanWrite.Value, result.Revision.Value), request.ExpectedRevision.Value == 0);
    }

    public async Task DeleteAssignmentAsync(Subject? subject, int campaignId, Guid characterId, int userId, long expectedRevision, CancellationToken cancellationToken)
    {
        await RequireAdminAsync(subject, campaignId, cancellationToken);
        await RequireCharacterAsync(campaignId, characterId, cancellationToken);
        var expected = RequireRevision(expectedRevision);
        if (!await resources.DeleteAssignmentAsync(campaignId, characterId, userId, expected, cancellationToken))
        {
            if (await resources.GetAssignmentAsync(campaignId, characterId, userId, cancellationToken) is null)
                throw NotFound();
            throw RevisionConflict(characterId);
        }
    }

    private async Task RequireDefinitionsReadAsync(Subject? subject, int campaignId, CancellationToken cancellationToken)
    {
        await definitionReadAccess.EnsureReadAsync(subject, campaignId, cancellationToken);
    }

    public async Task EnsureDefinitionsReadAsync(Subject? subject, int campaignId, CancellationToken cancellationToken) =>
        await RequireDefinitionsReadAsync(subject, campaignId, cancellationToken);

    public async Task EnsureAdminAsync(Subject? subject, int campaignId, CancellationToken cancellationToken) =>
        await RequireAdminAsync(subject, campaignId, cancellationToken);

    public async Task<CharacterMetadata> EnsureCharacterAccessAsync(Subject? subject, int campaignId, Guid characterId, bool write, CancellationToken cancellationToken) =>
        (await RequireCharacterAccessAsync(subject, campaignId, characterId, write, cancellationToken)).Character;

    public async Task<CalculationInputs> GetCalculationInputsAsync(Subject? subject, int campaignId, Guid characterId, CancellationToken cancellationToken)
    {
        var character = await EnsureCharacterAccessAsync(subject, campaignId, characterId, false, cancellationToken);
        var template = await GetTemplateDocumentAsync(campaignId, cancellationToken);
        var sheet = await GetCharacterDocumentAsync(campaignId, characterId, cancellationToken);
        return new CalculationInputs(character, template, sheet, ResolveEffectiveBaseValues(template.Data, sheet.Data));
    }

    private async Task RequireAdminAsync(Subject? subject, int campaignId, CancellationToken cancellationToken)
    {
        var access = await campaignService.GetAccessAsync(subject, campaignId, cancellationToken);
        if (!access.IsAdmin)
            throw Forbidden();
    }

    private async Task<(CharacterMetadata Character, CampaignAccess Access)> RequireCharacterAccessAsync(Subject? subject, int campaignId, Guid characterId, bool write, CancellationToken cancellationToken)
    {
        var result = await ResolveCharacterAccessAsync(subject, campaignId, characterId, cancellationToken);
        if (write && !result.CanWrite)
            throw Forbidden();
        return (result.Character, result.Access);
    }

    private async Task<(CharacterMetadata Character, CampaignAccess Access, bool CanWrite)> ResolveCharacterAccessAsync(Subject? subject, int campaignId, Guid characterId, CancellationToken cancellationToken)
    {
        var access = await campaignService.GetAccessAsync(subject, campaignId, cancellationToken);
        var character = await RequireCharacterAsync(campaignId, characterId, cancellationToken);
        var assignment = access.IsAdmin
            ? null
            : await resources.GetAssignmentAsync(campaignId, characterId, access.Subject.Id, cancellationToken);
        var decision = CharacterAccessRules.Resolve(
            access.IsAdmin,
            characterExists: true,
            assignmentCanWrite: assignment?.CanWrite);
        if (!decision.CanRead)
            throw Forbidden();
        return (character, access, decision.CanWrite);
    }

    private async Task<CharacterMetadata> RequireCharacterAsync(int campaignId, Guid characterId, CancellationToken cancellationToken) =>
        await resources.GetCharacterAsync(campaignId, characterId, cancellationToken) ?? throw NotFound();

    private async Task<TemplateMetadata> RequireTemplateAsync(int campaignId, CancellationToken cancellationToken) =>
        await resources.GetTemplateAsync(campaignId, cancellationToken) ?? throw NotFound();

    private async Task<ContentEnvelope<CharacterSheet>> GetCharacterDocumentAsync(int campaignId, Guid characterId, CancellationToken cancellationToken) =>
        await content.GetAsync<CharacterSheet>(CharacterCollection, campaignId, characterId, cancellationToken) ?? throw ContentMissing(characterId);

    internal async Task<ContentEnvelope<TemplateContent>> GetTemplateDocumentAsync(int campaignId, CancellationToken cancellationToken)
    {
        await RequireTemplateAsync(campaignId, cancellationToken);
        var envelope = await content.GetAsync<TemplateContent>(TemplateCollection, campaignId, TemplateResourceId, cancellationToken);
        return envelope ?? new ContentEnvelope<TemplateContent>(campaignId, Guid.Empty, 0, new TemplateContent(string.Empty, []));
    }

    internal Task<ContentEnvelope<CharacterSheet>?> ReadSheetDocumentAsync(string collection, int campaignId, Guid id, CancellationToken ct) =>
        content.GetAsync<CharacterSheet>(collection, campaignId, id, ct);

    internal async Task<ContentEnvelope<CharacterSheet>> GetSheetDocumentAsync(string collection, int campaignId, Guid id, CancellationToken ct) =>
        await ReadSheetDocumentAsync(collection, campaignId, id, ct) ?? throw ContentMissing(id);

    internal Task<ContentEnvelope<CharacterSheet>?> ReplaceSheetDocumentAsync(string collection, int campaignId, Guid id, long revision, CharacterSheet sheet, CancellationToken ct) =>
        content.ReplaceAsync(collection, campaignId, id, revision, sheet, ct);

    internal async Task<CharacterSheetEnvelope> BuildCharacterSheetAsync(int campaignId, CharacterMetadata character, ContentEnvelope<CharacterSheet> sheet, CancellationToken ct) =>
        await BuildEffectiveSheetAsync(campaignId, character, sheet, ct);

    internal async Task EnsureBestiaryAdminAsync(Subject? subject, int campaignId, CancellationToken ct) =>
        await RequireAdminAsync(subject, campaignId, ct);

    internal async Task<CharacterContentEnvelope> GetSheetBodyAsync(string collection, int campaignId, Guid id, Func<Task> authorizeAsync, CancellationToken ct)
    {
        await authorizeAsync();
        var sheet = await GetSheetDocumentAsync(collection, campaignId, id, ct);
        return new CharacterContentEnvelope(sheet.Data.Body, sheet.ContentRevision);
    }

    internal async Task<CharacterContentEnvelope> UpdateSheetBodyAsync(string collection, int campaignId, Guid id, CharacterContentRequest request, Func<Task> authorizeAsync, CancellationToken ct)
    {
        var expected = RequireRevision(request.ExpectedRevision);
        if (string.IsNullOrWhiteSpace(request.Body)) throw BadRequest("invalid_body", "body must contain non-whitespace content.");
        await authorizeAsync();
        var current = await GetSheetDocumentAsync(collection, campaignId, id, ct);
        if (current.ContentRevision != expected) throw RevisionConflict(id, "content_revision_conflict");
        var result = await ReplaceSheetDocumentAsync(collection, campaignId, id, expected, current.Data with { Body = request.Body }, ct);
        return result is null ? throw RevisionConflict(id, "content_revision_conflict") : new CharacterContentEnvelope(result.Data.Body, result.ContentRevision);
    }

    internal async Task<CharacterContentEnvelope> DeleteSheetBodyAsync(string collection, int campaignId, Guid id, long revision, Func<Task> authorizeAsync, CancellationToken ct)
    {
        var expected = RequireRevision(revision);
        await authorizeAsync();
        var current = await GetSheetDocumentAsync(collection, campaignId, id, ct);
        if (current.ContentRevision != expected) throw RevisionConflict(id, "content_revision_conflict");
        if (current.Data.Body is null) return new CharacterContentEnvelope(null, current.ContentRevision);
        var result = await ReplaceSheetDocumentAsync(collection, campaignId, id, expected, current.Data with { Body = null }, ct);
        return result is null ? throw RevisionConflict(id, "content_revision_conflict") : new CharacterContentEnvelope(null, result.ContentRevision);
    }

    internal async Task<(ContentEnvelope<CharacterSheet> Sheet, ContentEnvelope<TemplateContent> Template)> SetSheetBaseValueAsync(
        string collection,
        int campaignId,
        Guid id,
        Guid fieldId,
        long expectedRevision,
        JsonElement value,
        Func<Task> authorizeAsync,
        CancellationToken ct)
    {
        await authorizeAsync();
        var template = await GetTemplateDocumentAsync(campaignId, ct);
        var field = template.Data.BaseFields.SingleOrDefault(x => x.Id == fieldId) ?? throw NotFound();
        var current = await GetSheetDocumentAsync(collection, campaignId, id, ct);
        if (current.ContentRevision != expectedRevision) throw RevisionConflict(id, "content_revision_conflict");
        if (value.ValueKind == JsonValueKind.Undefined) throw BadRequest("invalid_value", "value is required.");
        ValidateValue(field.ValueType, value, field.Options);
        var saved = new SavedBaseValue(field.Id, field.TypeRevision, field.ValueType, value.Clone());
        var updated = current.Data with
        {
            BaseValues = current.Data.BaseValues.Where(x => x.BaseFieldId != fieldId).Append(saved).ToArray(),
            BaseRanges = (current.Data.BaseRanges ?? []).Where(x => x.BaseFieldId != fieldId).ToArray()
        };
        var result = await ReplaceSheetDocumentAsync(collection, campaignId, id, expectedRevision, updated, ct);
        if (result is null) throw RevisionConflict(id, "content_revision_conflict");
        return (result, template);
    }

    internal async Task<(ContentEnvelope<CharacterSheet> Sheet, ContentEnvelope<TemplateContent> Template)> DeleteSheetBaseValueAsync(
        string collection,
        int campaignId,
        Guid id,
        Guid fieldId,
        long expectedRevision,
        Func<Task> authorizeAsync,
        bool allowUnavailableRule,
        CancellationToken ct)
    {
        await authorizeAsync();
        var template = await GetTemplateDocumentAsync(campaignId, ct);
        var active = template.Data.BaseFields.Any(x => x.Id == fieldId);
        if (!active && !allowUnavailableRule) throw NotFound();
        var current = await GetSheetDocumentAsync(collection, campaignId, id, ct);
        if (current.ContentRevision != expectedRevision) throw RevisionConflict(id, "content_revision_conflict");
        var hasValue = current.Data.BaseValues.Any(x => x.BaseFieldId == fieldId);
        var hasRange = (current.Data.BaseRanges ?? []).Any(x => x.BaseFieldId == fieldId);
        if (!hasValue && !hasRange)
        {
            if (!active) throw NotFound();
            return (current, template);
        }
        var updated = current.Data with
        {
            BaseValues = current.Data.BaseValues.Where(x => x.BaseFieldId != fieldId).ToArray(),
            BaseRanges = (current.Data.BaseRanges ?? []).Where(x => x.BaseFieldId != fieldId).ToArray()
        };
        var result = await ReplaceSheetDocumentAsync(collection, campaignId, id, expectedRevision, updated, ct);
        if (result is null) throw RevisionConflict(id, "content_revision_conflict");
        return (result, template);
    }

    internal async Task<ContentEnvelope<TemplateContent>> ReplaceTemplateDocumentAsync(int campaignId, long expectedRevision, TemplateContent data, CancellationToken cancellationToken)
    {
        await RequireTemplateAsync(campaignId, cancellationToken);
        if (expectedRevision == 0)
        {
            try
            {
                return await content.CreateAsync(TemplateCollection, campaignId, TemplateResourceId, data, cancellationToken);
            }
            catch (ContentAlreadyPreparedException)
            {
                throw TemplateContentRevisionConflict(campaignId);
            }
        }

        var result = await content.ReplaceAsync(TemplateCollection, campaignId, TemplateResourceId, expectedRevision, data, cancellationToken);
        return result ?? throw TemplateContentRevisionConflict(campaignId);
    }

    private async Task<CharacterSheetEnvelope> ReadEffectiveSheetAsync(int campaignId, CharacterMetadata character, CancellationToken cancellationToken)
    {
        var sheet = await GetCharacterDocumentAsync(campaignId, character.Id, cancellationToken);
        return await BuildEffectiveSheetAsync(campaignId, character, sheet, cancellationToken);
    }

    private async Task<CharacterSheetEnvelope> BuildEffectiveSheetAsync(int campaignId, CharacterMetadata character, ContentEnvelope<CharacterSheet> sheet, CancellationToken cancellationToken)
    {
        var template = await GetTemplateDocumentAsync(campaignId, cancellationToken);
        var fields = ResolveEffectiveBaseValues(template.Data, sheet.Data);
        return new CharacterSheetEnvelope(sheet.ContentRevision, template.ContentRevision, sheet.Data.Description, fields);
    }

    internal static EffectiveBaseField[] ResolveEffectiveBaseValues(TemplateContent template, CharacterSheet sheet) =>
        template.BaseFields.Select(field =>
        {
            var saved = sheet.BaseValues.SingleOrDefault(value => value.BaseFieldId == field.Id);
            var explicitValue = saved is not null && saved.TypeRevision == field.TypeRevision && saved.ValueType == field.ValueType && IsValueCompatible(field.ValueType, saved.Value, field.Options);
            return new EffectiveBaseField(
                field.Id,
                field.Key,
                field.Title,
                field.Description,
                field.ValueType,
                field.TypeRevision,
                field.Options,
                (explicitValue ? saved!.Value : field.Value).Clone(),
                explicitValue);
        }).ToArray();

    internal static bool IsSavedRangeCompatible(long typeRevision, ValueType valueType, SavedBaseRange range) =>
        range.TypeRevision == typeRevision &&
        range.ValueType == valueType &&
        valueType is ValueType.Integer or ValueType.Number;

    private static BaseField[] BuildFields(BaseFieldInput[] inputs, BaseField[] previous)
    {
        var oldById = previous.ToDictionary(x => x.Id);
        var ids = new HashSet<Guid>();
        var keys = new HashSet<string>(StringComparer.Ordinal);
        var result = new BaseField[inputs.Length];
        for (var index = 0; index < inputs.Length; index++)
        {
            var input = inputs[index];
            if (input is null)
                throw BadRequest("invalid_field", "Base field entries cannot be null.");
            if (string.IsNullOrWhiteSpace(input.Key) || input.Title is null || input.Description is null || input.ValueType is null || input.Value.ValueKind == JsonValueKind.Undefined || input.Options is null)
                throw BadRequest("invalid_field", "Base field key, title, description, valueType, value, and options are required.");
            if (!Enum.IsDefined(input.ValueType.Value))
                throw BadRequest("invalid_value_type", "valueType is unknown.");
            if (!keys.Add(input.Key))
                throw BadRequest("duplicate_field_key", "Base field keys must be unique within the template.");
            var type = input.ValueType.Value;
            var options = ValidateOptions(type, input.Options);
            var id = input.Id ?? Guid.NewGuid();
            if (input.Id is null)
            {
                while (oldById.ContainsKey(id) || ids.Contains(id))
                    id = Guid.NewGuid();
            }
            if (!ids.Add(id))
                throw BadRequest("duplicate_field_id", "Base field IDs must be unique.");
            long typeRevision;
            if (input.Id is null)
            {
                typeRevision = 1;
            }
            else
            {
                if (!oldById.TryGetValue(id, out var oldField))
                    throw BadRequest("unknown_field", "The field ID is not active in this template.");
                if (!string.Equals(input.Key, oldField.Key, StringComparison.Ordinal))
                    throw BadRequest("field_key_immutable", "An existing field key cannot be changed.");
                typeRevision = oldField.TypeRevision + (oldField.ValueType == type ? 0 : 1);
            }
            var value = input.Value;
            ValidateValue(type, value, options);
            result[index] = new BaseField(id, input.Key, input.Title, input.Description, type, typeRevision, value.Clone(), options);
        }
        return result;
    }

    private static ChoiceOption[] ValidateOptions(ValueType type, ChoiceOption[] options)
    {
        if (type is not (ValueType.SingleChoice or ValueType.MultiChoice) && options.Length != 0)
            throw BadRequest("invalid_options", "Options are only valid for choice fields.");
        var keys = new HashSet<string>(StringComparer.Ordinal);
        foreach (var option in options)
        {
            if (option is null || string.IsNullOrWhiteSpace(option.OptionKey) || option.Title is null || !keys.Add(option.OptionKey))
                throw BadRequest("invalid_options", "Choice options must have unique non-whitespace optionKey values and a title.");
        }
        return options.ToArray();
    }

    private static void ValidateValue(ValueType type, JsonElement value, ChoiceOption[] options)
    {
        if (!IsValueCompatible(type, value, options))
            throw BadRequest("invalid_value", "The value is incompatible with the field type or current options.");
    }

    internal static bool IsValueCompatible(ValueType type, JsonElement value, ChoiceOption[] options)
    {
        try
        {
            switch (type)
            {
                case ValueType.Integer:
                    if (value.ValueKind != JsonValueKind.Number)
                        return false;
                    if (value.TryGetInt64(out _))
                        return true;
                    return value.TryGetDecimal(out var decimalValue) && decimal.Truncate(decimalValue) == decimalValue && decimalValue >= long.MinValue && decimalValue <= long.MaxValue;
                case ValueType.Number:
                    return value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out var number) && double.IsFinite(number);
                case ValueType.String:
                    return value.ValueKind == JsonValueKind.String;
                case ValueType.Boolean:
                    return value.ValueKind is JsonValueKind.True or JsonValueKind.False;
                case ValueType.SingleChoice:
                    return value.ValueKind == JsonValueKind.String && options.Any(x => x.OptionKey == value.GetString());
                case ValueType.MultiChoice:
                    if (value.ValueKind != JsonValueKind.Array)
                        return false;
                    var allowed = options.Select(x => x.OptionKey).ToHashSet(StringComparer.Ordinal);
                    var selected = new HashSet<string>(StringComparer.Ordinal);
                    foreach (var item in value.EnumerateArray())
                    {
                        if (item.ValueKind != JsonValueKind.String || item.GetString() is not { } key || !allowed.Contains(key) || !selected.Add(key))
                            return false;
                    }
                    return true;
                default:
                    return false;
            }
        }
        catch (InvalidOperationException)
        {
            return false;
        }
    }

    private Importance ParseDefaultImportance()
    {
        if (!Enum.TryParse<Importance>(options.Value.DefaultImportance, true, out var value) || !Enum.IsDefined(value))
            throw new InvalidOperationException("Characters:DefaultImportance was not validated.");
        return value;
    }

    private static void RequireImportance(Importance value)
    {
        if (!Enum.IsDefined(value))
            throw BadRequest("invalid_importance", "importance is unknown.");
    }

    private static void RequireName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw BadRequest("invalid_name", "A non-whitespace name is required.");
    }

    private static Guid RequireRequestId(Guid? requestId)
    {
        if (requestId is null || requestId == Guid.Empty)
            throw BadRequest("invalid_request_id", "A non-empty requestId is required.");
        return requestId.Value;
    }

    private static long RequireRevision(long? revision)
    {
        if (revision is null || revision < 1)
            throw BadRequest("invalid_revision", "expectedRevision must be at least 1.");
        return revision.Value;
    }

    private static long RequireNonnegativeRevision(long? revision)
    {
        if (revision is null || revision < 0)
            throw BadRequest("invalid_revision", "expectedRevision must be nonnegative.");
        return revision.Value;
    }

    private static TemplateMetadataDto ToDto(TemplateMetadata template) => new(template.CampaignId, template.Name, template.MetadataRevision);
    internal static CharacterMetadataDto ToDto(CharacterMetadata character) => new(character.Id, character.CampaignId, character.Name, character.Importance, character.MetadataRevision);
    private static CharacterAssignmentDto ToDto(CharacterAssignment assignment) => new(assignment.CampaignId, assignment.CharacterId, assignment.UserId, assignment.CanWrite, assignment.MetadataRevision);
    private static DomainException Forbidden() => new(403, "forbidden", "The operation is not permitted.");
    private static DomainException NotFound() => new(404, "not_found", "The requested resource was not found.");
    private static DomainException BadRequest(string code, string message) => new(400, code, message);
    private static DomainException RevisionConflict(Guid id, string code = "revision_conflict") => new(409, code, "The resource revision no longer matches.", id);
    private static DomainException RevisionConflict(int campaignId) => new(409, "revision_conflict", "The resource revision no longer matches.", campaignId);
    private static DomainException TemplateContentRevisionConflict(int campaignId) => new(409, "content_revision_conflict", "The content revision no longer matches.", campaignId);
    private static DomainException ContentMissing(Guid id) => new(503, "content_unavailable", "The content store does not contain the published resource.", id);
    private static bool IsSqlWriteFailure(Exception exception) => exception is DbUpdateException or DbException or CampaignStoreException;
}
