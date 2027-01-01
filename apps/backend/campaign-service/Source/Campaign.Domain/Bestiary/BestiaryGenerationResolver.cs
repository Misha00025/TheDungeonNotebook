using System.Text.Json;
using Tdn.Campaigns.Sheets;
using SheetValueType = Tdn.Campaigns.Sheets.ValueType;

namespace Tdn.Campaigns.Bestiary;

public sealed record GenerationChoice(Guid DefinitionId, decimal? Quantity, double? Chance);
public sealed record GenerationAlternative(Guid DefinitionId, decimal? Quantity, int Weight);
public sealed record GenerationGroup(double? Chance, GenerationAlternative[] Alternatives);
public sealed record GenerationChoices(GenerationChoice[] Direct, GenerationGroup[] Groups);
public sealed record GenerationSelection(Guid DefinitionId, decimal? Quantity);
public sealed record GenerationResolution(CharacterData Data, GenerationSelection[] Items, GenerationSelection[] Skills);

public static class BestiaryGenerationResolver
{
    public static GenerationResolution Resolve(
        TemplateData template,
        CreatureData creature,
        GenerationChoices items,
        GenerationChoices skills,
        Random random)
    {
        var resolved = SheetFields.ResolveCreature(template, creature);
        var values = new List<BaseValue>();
        foreach (var field in resolved.BaseFields)
        {
            if (field.RuleStatus != CreatureRuleStatus.Compatible)
                continue;
            if (field.Rule?.Value is { } fixedValue)
            {
                values.Add(fixedValue with { Value = fixedValue.Value.Clone() });
                continue;
            }
            if (field.CompatibleRange is not { } range)
                continue;
            if (range.ValueType == SheetValueType.Integer &&
                FieldValues.TryIntegerRange(range.Min, range.Max, out var minimumInteger, out var maximumInteger))
                values.Add(new BaseValue(range.Key, range.TypeRevision, range.ValueType,
                    JsonSerializer.SerializeToElement(DrawInteger(minimumInteger, maximumInteger, random))));
            else if (range.ValueType == SheetValueType.Number &&
                     FieldValues.TryNumberRange(range.Min, range.Max, out var minimumNumber, out var maximumNumber))
                values.Add(new BaseValue(range.Key, range.TypeRevision, range.ValueType,
                    JsonSerializer.SerializeToElement(DrawNumber(minimumNumber, maximumNumber, random))));
        }

        return new GenerationResolution(
            new CharacterData(values.ToArray()),
            ResolveChoices(items, random),
            ResolveChoices(skills, random));
    }

    private static GenerationSelection[] ResolveChoices(GenerationChoices choices, Random random)
    {
        var result = new List<GenerationSelection>();
        foreach (var choice in choices.Direct)
            if (Included(choice.Chance, random))
                result.Add(new GenerationSelection(choice.DefinitionId, choice.Quantity));
        foreach (var group in choices.Groups)
        {
            if (group.Alternatives.Length == 0 || !Included(group.Chance, random))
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
                    result.Add(new GenerationSelection(alternative.DefinitionId, alternative.Quantity));
                    break;
                }
            }
        }
        return result.ToArray();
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
