using System.Text.Json;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Catalog;
using Tdn.Campaigns.Operations;
using Tdn.Campaigns.Persistence;

namespace Tdn.Campaigns.Sheets;

public sealed class BestiaryGenerationService(
    SheetService sheets,
    CharacterCreationExecutor creation,
    IBestiaryGenerationStore generationStore,
    BestiaryGroupService<ItemCatalog> itemGroups,
    BestiaryGroupService<SkillCatalog> skillGroups,
    CatalogService<ItemCatalog> itemCatalog,
    CatalogService<SkillCatalog> skillCatalog,
    CharacterCatalogService<ItemCatalog> characterItems,
    CharacterCatalogService<SkillCatalog> characterSkills)
{
    public async Task<CharacterMetadataDto> CreateAsync(Subject? subject, int campaignId, BestiaryCommandRequest request, CancellationToken ct)
    {
        if (request.Command != "CreateCharacterFromCreature")
            throw BadRequest("invalid_command", "command must be CreateCharacterFromCreature.");
        if (request.CreatureId is not { } creatureId || creatureId == Guid.Empty)
            throw BadRequest("invalid_creature_id", "A non-empty creatureId is required.");
        var command = await sheets.PrepareCharacterCreationAsync(subject, campaignId, new CharacterCreateRequest
        {
            RequestId = request.RequestId,
            Name = request.Name,
            Importance = request.Importance
        }, ct);
        var acceptedSubject = await sheets.RequireAdminSubjectAsync(subject, campaignId, ct);
        var fingerprint = CanonicalJsonFingerprint.Compute(JsonSerializer.SerializeToElement(new
        {
            creatureId,
            name = command.Name,
            importance = (int)command.Importance
        }));

        return await creation.ExecuteAsync(
            "bestiary.characters.create",
            campaignId,
            acceptedSubject,
            command.RequestId,
            fingerprint,
            async (resourceId, ensureLeaseAsync, token) =>
            {
                return await generationStore.ExecuteAsync(campaignId, creatureId, async session =>
                {
                        var source = await session.ReadSourceAsync(token);
                        var sourceSheet = await sheets.GetSheetDocumentAsync(BestiaryService.Collection, campaignId, creatureId, token);
                        var template = await sheets.GetTemplateDocumentAsync(campaignId, token);
                        var rawItemGroups = await itemGroups.ReadForGenerationAsync(campaignId, creatureId, token);
                        var rawSkillGroups = await skillGroups.ReadForGenerationAsync(campaignId, creatureId, token);
                        var resolved = BestiaryGenerationResolver.Resolve(
                            sourceSheet.Data,
                            template.Data,
                            source.Items,
                            source.Skills,
                            rawItemGroups.Data,
                            rawSkillGroups.Data,
                            Random.Shared);
                        var itemIds = resolved.Items.Select(x => x.DefinitionId).Distinct().ToArray();
                        var skillIds = resolved.Skills.Select(x => x.DefinitionId).Distinct().ToArray();
                        await session.LockDefinitionsAsync(itemIds, skillIds, token);

                        var itemDefinitions = new Dictionary<Guid, CatalogEntry<ItemCatalog>>();
                        foreach (var id in itemIds)
                        {
                            var definition = await itemCatalog.GetVisibleEntryForCharacterAddAsync(acceptedSubject, campaignId, id, token);
                            await itemCatalog.GetDefinitionContentForCharacterAsync(campaignId, id, token);
                            itemDefinitions.Add(id, definition);
                        }
                        var skillDefinitions = new Dictionary<Guid, CatalogEntry<SkillCatalog>>();
                        foreach (var id in skillIds)
                        {
                            var definition = await skillCatalog.GetVisibleEntryForCharacterAddAsync(acceptedSubject, campaignId, id, token);
                            await skillCatalog.GetDefinitionContentForCharacterAsync(campaignId, id, token);
                            skillDefinitions.Add(id, definition);
                        }

                        var itemRows = PrepareItems(campaignId, resourceId, resolved.Items, itemDefinitions);
                        var skillRows = resolved.Skills.Select(selection =>
                        {
                            CharacterCatalogService<SkillCatalog>.ValidateQuantity(skillDefinitions[selection.DefinitionId], null, true);
                            return new CharacterCatalogEntry<SkillCatalog>
                            {
                                Id = Guid.NewGuid(),
                                CampaignId = campaignId,
                                CharacterId = resourceId,
                                CatalogEntryId = selection.DefinitionId,
                                Quantity = null
                            };
                        }).ToArray();
                        var metadata = new CharacterMetadata
                        {
                            Id = resourceId,
                            CampaignId = campaignId,
                            Name = command.Name,
                            Importance = command.Importance
                        };

                        var published = await sheets.PublishResourceCreationAsync(
                            campaignId,
                            command,
                            resourceId,
                            "characterSheets",
                            () => metadata,
                            (entity, cancellationToken) => session.PublishAsync(entity, itemRows, skillRows, ensureLeaseAsync, cancellationToken),
                            ensureLeaseAsync,
                            token,
                            resolved.Sheet,
                            async (_, lease, cancellationToken) =>
                            {
                                foreach (var entry in itemRows.Where(x => !CharacterCatalogService<ItemCatalog>.IsStackable(itemDefinitions[x.CatalogEntryId])))
                                {
                                    await lease(cancellationToken);
                                    await characterItems.CreateGeneratedLocalContentAsync(campaignId, entry.Id, cancellationToken);
                                }
                                foreach (var entry in skillRows)
                                {
                                    await lease(cancellationToken);
                                    await characterSkills.CreateGeneratedLocalContentAsync(campaignId, entry.Id, cancellationToken);
                                }
                            });
                        return SheetService.ToDto(published);
                }, token);
            },
            ct);
    }

    private static CharacterCatalogEntry<ItemCatalog>[] PrepareItems(
        int campaignId,
        Guid characterId,
        IReadOnlyList<BestiaryGenerationItem> selections,
        IReadOnlyDictionary<Guid, CatalogEntry<ItemCatalog>> definitions)
    {
        var rows = new List<CharacterCatalogEntry<ItemCatalog>>();
        var stackable = new Dictionary<Guid, CharacterCatalogEntry<ItemCatalog>>();
        foreach (var selection in selections)
        {
            var definition = definitions[selection.DefinitionId];
            var quantity = CharacterCatalogService<ItemCatalog>.ValidateQuantity(definition, selection.Quantity, true);
            if (CharacterCatalogService<ItemCatalog>.IsStackable(definition))
            {
                if (stackable.TryGetValue(definition.Id, out var existing))
                {
                    var combined = CharacterCatalogService<ItemCatalog>.AddQuantity(existing.Quantity!.Value, quantity!.Value);
                    CharacterCatalogService<ItemCatalog>.ValidateExistingQuantity(definition, combined);
                    existing.Quantity = combined;
                }
                else
                {
                    var entry = NewItem(campaignId, characterId, definition.Id, quantity);
                    stackable.Add(definition.Id, entry);
                    rows.Add(entry);
                }
            }
            else
                rows.Add(NewItem(campaignId, characterId, definition.Id, quantity));
        }
        return rows.ToArray();
    }

    private static CharacterCatalogEntry<ItemCatalog> NewItem(int campaignId, Guid characterId, Guid definitionId, decimal? quantity) =>
        new()
        {
            Id = Guid.NewGuid(),
            CampaignId = campaignId,
            CharacterId = characterId,
            CatalogEntryId = definitionId,
            Quantity = quantity
        };

    private static DomainException BadRequest(string code, string message) => new(400, code, message);
}
