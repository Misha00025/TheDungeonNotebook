using System.Text.Json;
using Tdn.Campaigns.Catalog;

namespace Tdn.Campaigns.Sheets;

public sealed record BestiaryGenerationItem(Guid DefinitionId, decimal? Quantity);
public sealed record BestiaryGenerationSkill(Guid DefinitionId);
public sealed record BestiaryGenerationResolution(CharacterSheet Sheet, BestiaryGenerationItem[] Items, BestiaryGenerationSkill[] Skills);

public static class BestiaryGenerationResolver
{
    public static BestiaryGenerationResolution Resolve(
        CharacterSheet sourceSheet,
        TemplateContent template,
        IReadOnlyList<BestiaryCatalogChoice<ItemCatalog>> itemChoices,
        IReadOnlyList<BestiaryCatalogChoice<SkillCatalog>> skillChoices,
        BestiaryGroupConfiguration itemGroups,
        BestiaryGroupConfiguration skillGroups,
        Random random)
    {
        var effective = SheetService.ResolveEffectiveBaseValues(template, sourceSheet).ToDictionary(x => x.Id);
        var values = new List<SavedBaseValue>();
        foreach (var field in template.BaseFields)
        {
            var fixedValue = sourceSheet.BaseValues.SingleOrDefault(x => x.BaseFieldId == field.Id);
            if (fixedValue is not null)
            {
                if (effective[field.Id].IsExplicit)
                    values.Add(fixedValue with { Value = fixedValue.Value.Clone() });
                continue;
            }

            var range = sourceSheet.BaseRanges?.SingleOrDefault(x => x.BaseFieldId == field.Id);
            if (range is null || !SheetService.IsSavedRangeCompatible(field.TypeRevision, field.ValueType, range))
                continue;
            if (field.ValueType == ValueType.Integer && range.Min.TryGetInt64(out var minInteger) && range.Max.TryGetInt64(out var maxInteger) && minInteger <= maxInteger)
                values.Add(new SavedBaseValue(field.Id, field.TypeRevision, field.ValueType, JsonSerializer.SerializeToElement(DrawInteger(minInteger, maxInteger, random))));
            else if (field.ValueType == ValueType.Number &&
                range.Min.TryGetDouble(out var minNumber) && range.Max.TryGetDouble(out var maxNumber) &&
                double.IsFinite(minNumber) && double.IsFinite(maxNumber) && minNumber <= maxNumber)
                values.Add(new SavedBaseValue(field.Id, field.TypeRevision, field.ValueType, JsonSerializer.SerializeToElement(DrawNumber(minNumber, maxNumber, random))));
        }

        var items = itemChoices.Where(x => Included(x.Chance, random))
            .Select(x => new BestiaryGenerationItem(x.CatalogEntryId, x.Quantity)).ToList();
        AddGroups(itemGroups, random, (id, quantity) => items.Add(new BestiaryGenerationItem(id, quantity)));
        var skills = skillChoices.Where(x => Included(x.Chance, random))
            .Select(x => new BestiaryGenerationSkill(x.CatalogEntryId)).ToList();
        AddGroups(skillGroups, random, (id, _) => skills.Add(new BestiaryGenerationSkill(id)));
        var sheet = new CharacterSheet(sourceSheet.Description, values.ToArray()) { Body = sourceSheet.Body };
        return new BestiaryGenerationResolution(sheet, items.ToArray(), skills.ToArray());
    }

    private static void AddGroups(BestiaryGroupConfiguration configuration, Random random, Action<Guid, decimal?> add)
    {
        foreach (var group in configuration.Groups)
        {
            if (!Included(group.Chance, random))
                continue;
            long total = 0;
            foreach (var alternative in group.Alternatives)
                total = checked(total + alternative.Weight);
            var draw = random.NextInt64(total);
            foreach (var alternative in group.Alternatives)
            {
                draw -= alternative.Weight;
                if (draw < 0)
                {
                    add(alternative.CatalogEntryId, alternative.Quantity);
                    break;
                }
            }
        }
    }

    private static bool Included(double? chance, Random random) =>
        chance is null || random.NextDouble() < chance.Value;

    private static long DrawInteger(long min, long max, Random random)
    {
        var width = (UInt128)((Int128)max - min) + 1;
        ulong offset;
        if (width == (UInt128)ulong.MaxValue + 1)
            offset = NextUInt64(random);
        else
        {
            var bound = (ulong)width;
            var threshold = unchecked(0UL - bound) % bound;
            ulong value;
            do { value = NextUInt64(random); } while (value < threshold);
            offset = value % bound;
        }
        return (long)((Int128)min + offset);
    }

    private static ulong NextUInt64(Random random)
    {
        Span<byte> bytes = stackalloc byte[sizeof(ulong)];
        random.NextBytes(bytes);
        return BitConverter.ToUInt64(bytes);
    }

    private static double DrawNumber(double min, double max, Random random)
    {
        if (min == max)
            return min;
        var fraction = random.NextDouble();
        if (min < 0 && max > 0)
            return min * (1 - fraction) + max * fraction;
        return min + (max - min) * fraction;
    }
}
