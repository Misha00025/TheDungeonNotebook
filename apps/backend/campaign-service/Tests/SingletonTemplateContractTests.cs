using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Computation;
using Tdn.Campaigns.Http;
using Tdn.Campaigns.Sheets;
using FieldValueType = Tdn.Campaigns.Sheets.ValueType;

namespace CampaignService.Tests;

public sealed class SingletonTemplateContractTests
{
    [Fact]
    public async Task CharacterCreateAndFieldSourceRejectTemplateSelectors()
    {
        var fixture = SheetServiceTests.CreateFixture();
        var controller = new CharactersController(fixture.Characters, fixture.Editing, fixture.Reads, null!)
        {
            ControllerContext = new ControllerContext { HttpContext = AdminContext() }
        };
        using var withSelector = JsonDocument.Parse(
            """{"name":"Character","templateId":"00000000-0000-0000-0000-000000000001"}""");
        var invalid = await Assert.ThrowsAsync<CampaignApiInputException>(() =>
            controller.Create(7, withSelector.RootElement, default));
        Assert.Equal("invalid_request", invalid.Code);

        using var selectorFree = JsonDocument.Parse("""{"name":"Character"}""");
        var created = Assert.IsType<CreatedResult>(await controller.Create(7, selectorFree.RootElement, default));
        using var createdBody = JsonDocument.Parse(JsonSerializer.Serialize(created.Value, JsonOptions()));
        Assert.Equal("Character", createdBody.RootElement.GetProperty("name").GetString());

        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        options.Converters.Add(new FieldSourceJsonConverter());
        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<FieldSource>(
            """{"kind":"Base","fieldKey":"strength","templateId":"00000000-0000-0000-0000-000000000001"}""", options));
        var source = JsonSerializer.Deserialize<FieldSource>(
            """{"kind":"Base","fieldKey":"strength"}""", options);
        Assert.Equal(FieldSourceKind.Base, source!.Kind);
        Assert.Equal("strength", source.FieldKey);
    }

    [Fact]
    public async Task TemplateGetSerializesSingletonMetadataAndDataWithoutResourceSelector()
    {
        var fixture = SheetServiceTests.CreateFixture();
        await fixture.Templates.PutMetadataAsync(new Subject(SubjectType.Admin, 9), 7,
            new TemplateMetadataChange("Template", "A template"), default);
        await fixture.Templates.PutDataAsync(new Subject(SubjectType.Admin, 9), 7,
            new TemplateDataChange([new BaseDefinition("strength", "Strength", "", FieldValueType.Integer,
                JsonSerializer.SerializeToElement(1), [])], []), default);
        var controller = new TemplatesController(fixture.Templates)
        {
            ControllerContext = new ControllerContext { HttpContext = AdminContext() }
        };

        var response = Assert.IsType<OkObjectResult>(await controller.Get(7, default));
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(response.Value, JsonOptions()));
        Assert.Equal(
            new[] { "campaignId", "data", "description", "name" },
            json.RootElement.EnumerateObject().Select(x => x.Name).Order(StringComparer.Ordinal).ToArray());
        Assert.Equal(7, json.RootElement.GetProperty("campaignId").GetInt32());
        Assert.Equal("Template", json.RootElement.GetProperty("name").GetString());
        Assert.Equal("A template", json.RootElement.GetProperty("description").GetString());

        var data = json.RootElement.GetProperty("data");
        Assert.Equal(new[] { "baseFields", "virtualFields" },
            data.EnumerateObject().Select(x => x.Name).Order(StringComparer.Ordinal).ToArray());
        Assert.DoesNotContain(data.EnumerateObject(), x => x.Name is "resourceId" or "id" or "key");

        var character = await fixture.Characters.CreateAsync(new Subject(SubjectType.Admin, 9), 7,
            new CharacterCreate("Character", null, null), default);
        var characterJson = JsonSerializer.SerializeToElement(character.Metadata, JsonOptions());
        Assert.DoesNotContain(characterJson.EnumerateObject(), x => x.Name is "templateId" or "template");

        var source = JsonSerializer.SerializeToElement(new FieldSource(FieldSourceKind.Base, "strength"), JsonOptions());
        Assert.DoesNotContain(source.EnumerateObject(), x => x.Name is "templateId" or "template");
    }

    [Fact]
    public void TemplateControllerExposesFiveSingletonActionsWithoutUuidSelectors()
    {
        var controller = typeof(TemplatesController);
        Assert.Equal("api/campaigns/{campaignId:int}/system/template",
            controller.GetCustomAttributes(typeof(RouteAttribute), false).Cast<RouteAttribute>().Single().Template);

        var routed = controller.GetMethods(System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.Public |
                System.Reflection.BindingFlags.DeclaredOnly)
            .Where(x => x.GetCustomAttributes(typeof(HttpMethodAttribute), false).Length > 0).ToArray();
        Assert.Equal(5, routed.Length);
        Assert.Equal(
            new[] { ("GET", ""), ("PATCH", ""), ("PATCH", "data"), ("PUT", ""), ("PUT", "data") },
            routed.Select(x =>
                {
                    var action = x.GetCustomAttributes(typeof(HttpMethodAttribute), false)
                        .Cast<HttpMethodAttribute>().Single();
                    return (action.HttpMethods.Single(), action.Template ?? "");
                })
                .OrderBy(x => x.Item1, StringComparer.Ordinal)
                .ThenBy(x => x.Item2, StringComparer.Ordinal)
                .ToArray());
        Assert.DoesNotContain(routed, x => x.GetParameters().Any(p => p.ParameterType == typeof(Guid)));
    }

    private static DefaultHttpContext AdminContext()
    {
        var context = new DefaultHttpContext();
        context.Request.Headers["X-Subject"] = """{"type":"Admin","id":9}""";
        return context;
    }

    private static JsonSerializerOptions JsonOptions()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        options.Converters.Add(new JsonStringEnumConverter());
        options.Converters.Add(new FieldSourceJsonConverter());
        return options;
    }
}
