using Tdn.Campaigns.Access;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Computation;

namespace Tdn.Campaigns.Sheets;

public sealed record RawSheet(string Description, IReadOnlyList<ResolvedBaseField> BaseFields);

public sealed record ComputedSheet(
    string Description,
    IReadOnlyList<ResolvedBaseField> BaseFields,
    IReadOnlyList<VirtualResult> VirtualFields,
    IReadOnlyList<ModifierResult> ModifierResults);

public sealed record CreatureSheet(string Description, ResolvedCreatureSheet Fields);

public sealed class SheetReadService(
    ICharacterAccess characters,
    ICreatureAccess creatures,
    ITemplateReader templates,
    ISheetDataStore data,
    ComputedSheetService computedSheets)
{
    public async Task<RawSheet> GetRawAsync(
        Subject? subject, int campaignId, Guid characterId, CancellationToken cancellationToken)
    {
        var (description, _, fields) =
            await ReadCharacterAsync(subject, campaignId, characterId, cancellationToken);
        return new RawSheet(description, fields);
    }

    public async Task<ComputedSheet> GetComputedAsync(
        Subject? subject, int campaignId, Guid characterId, CancellationToken cancellationToken)
    {
        var (description, template, fields) =
            await ReadCharacterAsync(subject, campaignId, characterId, cancellationToken);
        var result = await computedSheets.CalculateAsync(
            campaignId, characterId, fields, template.VirtualFields, cancellationToken);
        return new ComputedSheet(
            description,
            result.BaseFields,
            result.VirtualFields,
            result.ModifierResults);
    }

    public async Task<CreatureSheet> GetCreatureAsync(
        Subject? subject, int campaignId, Guid creatureId, CancellationToken cancellationToken)
    {
        var metadata = await creatures.RequireAsync(subject, campaignId, creatureId, cancellationToken);
        var template = await templates.GetTemplateAsync(campaignId, cancellationToken);
        var creature = await data.GetCreatureAsync(creatureId, cancellationToken);
        return new CreatureSheet(metadata.Description, SheetFields.ResolveCreature(template, creature));
    }

    private async Task<(string Description, TemplateData Template, ResolvedBaseField[] Fields)> ReadCharacterAsync(
        Subject? subject, int campaignId, Guid characterId, CancellationToken cancellationToken)
    {
        var character = await characters.RequireAsync(subject, campaignId, characterId, false, cancellationToken);
        var template = await templates.GetTemplateAsync(campaignId, cancellationToken);
        var saved = await data.GetCharacterAsync(characterId, cancellationToken);
        return (
            character.Metadata.Description,
            template,
            SheetFields.ResolveCharacter(template, saved));
    }
}
