using Tdn.Campaigns.Access;
using Tdn.Campaigns.Computation;

namespace CampaignService.Tests;

public sealed class FormulaCreationTests
{
    private static readonly Subject Admin = new(SubjectType.Admin, 9);

    [Fact]
    public async Task EachFormulaCreationGetsAnIndependentServerId()
    {
        var fixture = SheetServiceTests.CreateFixture();

        var first = await fixture.Formulas.CreateAsync(Admin, 7, "Damage", new FormulaContent("strength * 2", ["strength"]), default);
        var second = await fixture.Formulas.CreateAsync(Admin, 7, "Damage", new FormulaContent("strength * 2", ["strength"]), default);

        Assert.NotEqual(Guid.Empty, first.Metadata.Id);
        Assert.NotEqual(Guid.Empty, second.Metadata.Id);
        Assert.NotEqual(first.Metadata.Id, second.Metadata.Id);
        Assert.Equal(2, fixture.Resources.FormulaCreateAttempts);
        Assert.Equal(2, fixture.Resources.Formulas.Count);
        Assert.Equal(2, fixture.Data.Formulas.Count);
        Assert.Equal(2, fixture.Data.Writes);
        Assert.All(fixture.Resources.Formulas, formula => Assert.Contains(formula.Id, fixture.Data.Formulas.Keys));
        Assert.All(fixture.Resources.Formulas, formula => Assert.Equal("Damage", formula.Name));
        Assert.Equal("strength * 2", fixture.Data.Formulas[first.Metadata.Id].Expression);
        Assert.Equal(new[] { "strength" }, fixture.Data.Formulas[first.Metadata.Id].Parameters);
        Assert.Equal("strength * 2", fixture.Data.Formulas[second.Metadata.Id].Expression);
        Assert.Equal(new[] { "strength" }, fixture.Data.Formulas[second.Metadata.Id].Parameters);
    }
}
