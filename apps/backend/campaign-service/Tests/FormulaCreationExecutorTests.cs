using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Computation;

namespace CampaignService.Tests;

public sealed class FormulaCreationExecutorTests
{
    private static readonly Subject Admin = new(SubjectType.Admin, 9);

    [Fact]
    public async Task CompletedFormulaCreationReturnsSameServerIdAfterRetryAndStatusRead()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var formulas = SheetServiceTests.CreateFormulaService(fixture);
        var requestId = Guid.NewGuid();
        var request = new FormulaCreateRequest
        {
            RequestId = requestId,
            Name = "Damage",
            Expression = "strength * 2",
            Parameters = ["strength"]
        };

        await formulas.CreateAsync(Admin, 7, request, default);
        var retry = await formulas.CreateAsync(Admin, 7, request, default);
        var status = await formulas.GetCreationStatusAsync(Admin, 7, requestId, default);

        Assert.NotEqual(requestId, retry.Id);
        Assert.Equal(retry, status.Result);
        Assert.Equal(requestId, status.RequestId);
        Assert.Equal("completed", status.State);
        Assert.Single(fixture.Resources.Formulas);
        Assert.Equal(1, fixture.Resources.FormulaCreateAttempts);
        Assert.Equal(1, fixture.Content.CreateCount);
        var storedFormula = Assert.Single(fixture.Resources.Formulas);
        Assert.Equal(retry.Id, storedFormula.Id);
        var storedContent = fixture.Content.GetData<FormulaContent>("formulaContents", 7, storedFormula.Id);
        Assert.Equal("strength * 2", storedContent.Expression);
        Assert.Equal(new[] { "strength" }, storedContent.Parameters);
    }
}
