using System.Text.Json;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Sheets;
using FieldValueType = Tdn.Campaigns.Sheets.ValueType;

namespace CampaignService.Tests;

public class ComputationTests
{
    [Theory]
    [InlineData("2.5", 3L)]
    [InlineData("-2.5", -3L)]
    [InlineData("2.4", 2L)]
    [InlineData("-2.4", -2L)]
    [InlineData("2.6", 3L)]
    [InlineData("-2.6", -3L)]
    public void IntegerResultsRoundAwayFromZero(string expression, long expected) =>
        Assert.Equal(expected, Assert.IsType<long>(Calculate([Node(1, expression, NumericResultType.Integer)]).VirtualFields.Single().Value));

    [Fact]
    public void FractionalNumberIsKeptAndRoundedIntegerFeedsDependent()
    {
        var integer = Node(1, "2.5", NumericResultType.Integer);
        var dependent = Node(2, "x + 0.5", NumericResultType.Number, Bind("x", FieldSourceKind.Virtual, integer.Field.Key));
        var fractional = Node(3, "2.4", NumericResultType.Number);
        var result = Calculate([integer, dependent, fractional]);
        Assert.Equal(3L, result.VirtualFields[0].Value);
        Assert.Equal(3.5d, result.VirtualFields[1].Value);
        Assert.Equal(2.4d, result.VirtualFields[2].Value);
    }

    [Fact]
    public void BooleanAndChoiceConditionalsAreLazy()
    {
        var fields = new[] { Base(10, FieldValueType.Boolean, "true"), Base(11, FieldValueType.SingleChoice, "\"yes\"") };
        var boolean = Node(1, "{b == true ? 7 : 1 / 0}", NumericResultType.Integer, Bind("b", FieldSourceKind.Base, fields[0].Key));
        var choice = Node(2, "{c == \"yes\" ? 4 : 1 / 0}", NumericResultType.Integer, Bind("c", FieldSourceKind.Base, fields[1].Key));
        var result = Calculate([boolean, choice], fields);
        Assert.Equal(7L, result.VirtualFields[0].Value);
        Assert.Equal(4L, result.VirtualFields[1].Value);
    }

    [Fact]
    public void RejectsNonNumericResultsAndForbiddenCoercion()
    {
        var fields = new[] { Base(10, FieldValueType.Boolean, "true"), Base(11, FieldValueType.String, "\"4\"") };
        var nodes = new[] { Node(1, "b", NumericResultType.Number, Bind("b", FieldSourceKind.Base, fields[0].Key)),
            Node(2, "\"text\"", NumericResultType.Number), Node(3, "b + 1", NumericResultType.Number, Bind("b", FieldSourceKind.Base, fields[0].Key)),
            Node(4, "s + 1", NumericResultType.Number, Bind("s", FieldSourceKind.Base, fields[1].Key)) };
        var result = Calculate(nodes, fields);
        Assert.Equal("type_error", result.VirtualFields[0].Diagnostic?.Code);
        Assert.Equal("type_error", result.VirtualFields[1].Diagnostic?.Code);
        Assert.NotNull(result.VirtualFields[2].Diagnostic);
        Assert.NotNull(result.VirtualFields[3].Diagnostic);
    }

    [Fact]
    public void ResolvesBaseAndVirtualBindingsAndMultipleInputs()
    {
        var bases = new[] { Base(10, FieldValueType.Integer, "2"), Base(11, FieldValueType.Integer, "3") };
        var parent = Node(1, "parent + y", NumericResultType.Integer,
            new() { ["parent"] = new(FieldSourceKind.Base, bases[0].Key), ["y"] = new(FieldSourceKind.Base, bases[1].Key) });
        var child = Node(2, "parent * 2", NumericResultType.Integer, Bind("parent", FieldSourceKind.Virtual, parent.Field.Key));
        var result = Calculate([parent, child], bases);
        Assert.Equal(5L, result.VirtualFields[0].Value);
        Assert.Equal(10L, result.VirtualFields[1].Value);
    }

    [Theory]
    [InlineData("parent", "parent", "missing_input")]
    [InlineData("parent", "Parent", "missing_input")]
    public void ParameterBindingsAreRequiredAndCaseSensitive(string expressionParameter, string bindingName, string diagnostic)
    {
        var node = Node(1, expressionParameter, NumericResultType.Integer,
            bindingName == expressionParameter ? new() : Bind(bindingName, FieldSourceKind.Base, Key(10)), [expressionParameter]);
        Assert.Equal(diagnostic, Calculate([node], [Base(10, FieldValueType.Integer, "2")]).VirtualFields.Single().Diagnostic?.Code);
    }

    [Fact]
    public void ParentNamedVirtualBindingCanCreateCycle()
    {
        var node = Node(1, "parent", NumericResultType.Integer, Bind("parent", FieldSourceKind.Virtual, Key(1)));
        Assert.Equal("cycle", Calculate([node]).VirtualFields.Single().Diagnostic?.Code);
    }

    [Fact]
    public void CyclesAreIsolatedAndIndependentNodesCalculate()
    {
        var a = Node(1, "b + 1", NumericResultType.Integer, Bind("b", FieldSourceKind.Virtual, Key(2)));
        var b = Node(2, "a + 1", NumericResultType.Integer, Bind("a", FieldSourceKind.Virtual, a.Field.Key));
        var self = Node(3, "self + 1", NumericResultType.Integer, Bind("self", FieldSourceKind.Virtual, Key(3)));
        var good = Node(4, "42", NumericResultType.Integer);
        var result = Calculate([a, b, self, good]);
        Assert.Equal("cycle", result.VirtualFields[0].Diagnostic?.Code);
        Assert.Equal("cycle", result.VirtualFields[1].Diagnostic?.Code);
        Assert.Equal("cycle", result.VirtualFields[2].Diagnostic?.Code);
        Assert.Equal(42L, result.VirtualFields[3].Value);
    }

    [Fact]
    public void ReportsMissingReferencesFormulaAndUndeclaredParameters()
    {
        var nodes = new[] { Node(1, "x + 1", NumericResultType.Number, parameters: ["x"]),
            Node(2, "x + 1", NumericResultType.Number, Bind("x", FieldSourceKind.Base, Key(99))),
            Node(3, "x + 1", NumericResultType.Number, Bind("x", FieldSourceKind.Base, Key(20)), []),
            Node(4, null, NumericResultType.Number, formulaId: GuidFrom(404)) };
        var result = Calculate(nodes, [Base(20, FieldValueType.Integer, "2")]);
        Assert.Equal("missing_input", result.VirtualFields[0].Diagnostic?.Code);
        Assert.Equal("unknown_reference", result.VirtualFields[1].Diagnostic?.Code);
        Assert.Equal("unknown_parameter", result.VirtualFields[2].Diagnostic?.Code);
        Assert.Equal("missing_formula", result.VirtualFields[3].Diagnostic?.Code);
    }

    [Fact]
    public void TwoFieldsUseTheirSelectedSharedFormula()
    {
        var first = Node(1, "x + 5", NumericResultType.Integer, Bind("x", FieldSourceKind.Base, Key(10)));
        var second = Node(2, "x + 2", NumericResultType.Integer, Bind("x", FieldSourceKind.Base, Key(10)));
        var result = Calculate([first, second], [Base(10, FieldValueType.Integer, "3")]);
        Assert.Equal(8L, result.VirtualFields[0].Value);
        Assert.Equal(5L, result.VirtualFields[1].Value);
    }

    [Fact]
    public void ResultsAreTransientAndFailuresContainNoInputValues()
    {
        var result = Calculate([Node(1, "1 / 0", NumericResultType.Number)]);
        Assert.Null(result.VirtualFields.Single().Value);
        Assert.Equal("arithmetic_error", result.VirtualFields.Single().Diagnostic?.Code);
        Assert.DoesNotContain("1 / 0", result.VirtualFields.Single().Diagnostic?.Message);
    }

    [Fact]
    public void IntegralJsonNumberAboveDoublePrecisionRemainsExact()
    {
        var input = Base(10, FieldValueType.Integer, "9007199254740993.0");
        var result = Calculate([Node(1, "x", NumericResultType.Integer, Bind("x", FieldSourceKind.Base, input.Key))], [input]);
        Assert.Equal(9007199254740993L, result.VirtualFields.Single().Value);
    }

    [Fact]
    public void MissingFormulaReturnsNullAndDiagnostic()
    {
        var node = Node(1, null, NumericResultType.Integer, formulaId: GuidFrom(404));
        var result = Calculate([node]);
        Assert.Null(result.VirtualFields.Single().Value);
        Assert.Equal("missing_formula", result.VirtualFields.Single().Diagnostic?.Code);
    }

    [Fact]
    public void UnselectedCyclicDependencyDoesNotBreakConditionalValue()
    {
        var cyclic = Node(1, "self + 1", NumericResultType.Integer, Bind("self", FieldSourceKind.Virtual, Key(1)));
        var conditional = Node(2, "true ? 8 : other", NumericResultType.Integer, Bind("other", FieldSourceKind.Virtual, cyclic.Field.Key));
        var result = Calculate([cyclic, conditional]);
        Assert.Equal("cycle", result.VirtualFields[0].Diagnostic?.Code);
        Assert.Equal(8L, result.VirtualFields[1].Value);
    }

    [Fact]
    public async Task FormulaCreationRejectsInvalidExpressionsWithoutEchoingThem()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var invalid = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Formulas.CreateAsync(new Subject(SubjectType.Admin, 9), 7, "invalid", new FormulaContent("this is not valid !!!", []), default));
        Assert.Equal(ApplicationFailureCategory.InvalidInput, invalid.Category);
        Assert.Equal("invalid_formula", invalid.Code);
        Assert.DoesNotContain("this is not valid", invalid.Message);
        var undeclared = await Assert.ThrowsAsync<ApplicationFailureException>(() =>
            fixture.Formulas.CreateAsync(new Subject(SubjectType.Admin, 9), 7, "undeclared", new FormulaContent("x + 1", []), default));
        Assert.Equal("invalid_formula", undeclared.Code);
    }

    [Fact]
    public void PreparedPublicExpressionCanBeEvaluatedRepeatedlyWithFreshResolvers()
    {
        var prepared = ExpressionAdapter.Prepare("x + 1");
        Assert.Equal(2d, Convert.ToDouble(prepared.Evaluate(_ => 1)));
        Assert.Equal(3d, Convert.ToDouble(prepared.Evaluate(_ => 2)));
    }

    private static ComputationResult Calculate(IReadOnlyList<TestNode> nodes, IReadOnlyList<ResolvedBaseField>? bases = null)
    {
        var definitions = nodes.Select(x => x.Field).ToArray();
        var formulas = nodes.Where(x => x.Formula is not null).ToDictionary(x => x.Field.FormulaId, x => x.Formula!);
        return SheetCalculator.Calculate(bases ?? [], definitions, formulas, []);
    }

    private static TestNode Node(int id, string? expression, NumericResultType resultType,
        Dictionary<string, FieldSource>? bindings = null, string[]? parameters = null, Guid? formulaId = null) =>
        new(new VirtualDefinition(Key(id), "field", "", resultType, formulaId ?? GuidFrom(id + 1000), bindings ?? new()),
            expression is null ? null : new FormulaContent(expression, parameters ?? (bindings ?? new()).Keys.ToArray()));

    private static Dictionary<string, FieldSource> Bind(string name, FieldSourceKind kind, string key) =>
        new(StringComparer.Ordinal) { [name] = new(kind, key) };

    private static ResolvedBaseField Base(int id, FieldValueType type, string json) =>
        new(Key(id), "base", "", type, [], JsonDocument.Parse(json).RootElement.Clone(), false);
    private static string Key(int id) => "field" + id;
    private static Guid GuidFrom(int value) => Guid.Parse($"00000000-0000-0000-0000-{value:D12}");
    private sealed record TestNode(VirtualDefinition Field, FormulaContent? Formula);
}
