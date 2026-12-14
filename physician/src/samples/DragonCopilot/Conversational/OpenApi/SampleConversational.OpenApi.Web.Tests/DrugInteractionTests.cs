// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using SampleConversational.OpenApi.Web.Services;

namespace SampleConversational.OpenApi.Web.Tests;

public class DrugInteractionTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    [Theory]
    [InlineData("warfarin", "aspirin", "major")]
    [InlineData("Aspirin", " Warfarin ", "major")]
    [InlineData("metformin", "lisinopril", "none")]
    [InlineData("water", "salt", "unknown")]
    public void Check_ReturnsSeverity(string a, string b, string severity)
    {
        Assert.Equal(severity, DrugInteractions.Check(new DrugInteractionRequest(a, b)).Severity);
    }

    [Fact]
    public async Task Health_ReturnsOk()
    {
        using var client = factory.CreateClient();
        using var response = await client.GetAsync(new Uri("/health", UriKind.Relative));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task OpenApiDocument_ExposesOperationAndServer()
    {
        using var client = factory.CreateClient();
        var document = JsonNode.Parse(await client.GetStringAsync(new Uri("/openapi/v1.json", UriKind.Relative)))!;

        Assert.StartsWith("3.0", document["openapi"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.Equal("checkDrugInteraction", document["paths"]!["/interactions/check"]!["post"]!["operationId"]!.GetValue<string>());
        Assert.NotEmpty(document["servers"]!.AsArray());
        Assert.Null(document["paths"]!["/health"]);
    }

    [Fact]
    public async Task CheckEndpoint_ReturnsExtractableFieldsAndEchoesCorrelationHeader()
    {
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, new Uri("/interactions/check", UriKind.Relative))
        {
            Content = JsonContent.Create(new { medicationA = "warfarin", medicationB = "aspirin", locale = "en-US" }),
        };
        request.Headers.Add("x-correlation-id", "corr-1");

        using var response = await client.SendAsync(request);
        response.EnsureSuccessStatusCode();
        var body = JsonNode.Parse(await response.Content.ReadAsStringAsync())!;

        Assert.Contains("bleeding", body["summary"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.NotEmpty(body["sources"]!.AsArray().Select(s => s!["url"]!.GetValue<string>()));
        Assert.Equal("corr-1", body["correlationId"]!.GetValue<string>());
        Assert.Empty(body["patientContextFields"]!.AsArray());
    }

    [Fact]
    public async Task OpenApiDocument_DeclaresPlatformBoundFieldsAsOptional()
    {
        using var client = factory.CreateClient();
        var document = JsonNode.Parse(await client.GetStringAsync(new Uri("/openapi/v1.json", UriKind.Relative)))!;
        var schema = document["components"]!["schemas"]!["DrugInteractionRequest"]!;
        var properties = schema["properties"]!.AsObject();
        var required = schema["required"]?.AsArray().Select(r => r!.GetValue<string>()).ToList() ?? [];

        Assert.True(properties.ContainsKey("medicationA"));
        Assert.True(properties.ContainsKey("patientContext"));
        Assert.True(properties.ContainsKey("locale"));
        Assert.DoesNotContain("patientContext", required);
        Assert.DoesNotContain("locale", required);
    }

    [Fact]
    public async Task OpenApiDocument_ServersHonorForwardedHeaders()
    {
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri("/openapi/v1.json", UriKind.Relative));
        request.Headers.Add("X-Forwarded-Proto", "https");
        request.Headers.Add("X-Forwarded-Host", "api.contoso.example");

        using var response = await client.SendAsync(request);
        response.EnsureSuccessStatusCode();
        var document = JsonNode.Parse(await response.Content.ReadAsStringAsync())!;

        Assert.Equal("https://api.contoso.example", document["servers"]![0]!["url"]!.GetValue<string>());
    }

    [Fact]
    public async Task CheckEndpoint_AcceptsOptionalPatientContextBody()
    {
        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync(
            new Uri("/interactions/check", UriKind.Relative),
            new
            {
                medicationA = "warfarin",
                medicationB = "aspirin",
                patientContext = new { patientId = "synthetic-1", birthDate = "1970-01-01" },
            });
        response.EnsureSuccessStatusCode();
        var raw = await response.Content.ReadAsStringAsync();
        var body = JsonNode.Parse(raw)!;

        Assert.Equal(["patientId", "birthDate"], body["patientContextFields"]!.AsArray().Select(f => f!.GetValue<string>()));
        Assert.DoesNotContain("synthetic-1", raw, StringComparison.Ordinal);
    }

    [Fact]
    public async Task CheckEndpoint_MissingMedication_ReturnsBadRequest()
    {
        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync(
            new Uri("/interactions/check", UriKind.Relative),
            new { medicationA = "warfarin", medicationB = "" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task CheckEndpoint_AcceptEventStream_StreamsAgUiTextAndFinishesWithSameResult()
    {
        using var client = factory.CreateClient();
        var body = new { medicationA = "warfarin", medicationB = "aspirin" };
        using var buffered = await client.PostAsJsonAsync(new Uri("/interactions/check", UriKind.Relative), body);
        var expected = JsonNode.Parse(await buffered.Content.ReadAsStringAsync())!;

        using var request = new HttpRequestMessage(HttpMethod.Post, new Uri("/interactions/check", UriKind.Relative))
        {
            Content = JsonContent.Create(body),
        };
        request.Headers.Accept.ParseAdd("text/event-stream, application/json");
        using var response = await client.SendAsync(request);
        response.EnsureSuccessStatusCode();

        Assert.Equal("text/event-stream", response.Content.Headers.ContentType!.MediaType);
        var frames = (await response.Content.ReadAsStringAsync())
            .Split("\n\n", StringSplitOptions.RemoveEmptyEntries)
            .ToList();

        Assert.All(frames, f => Assert.StartsWith("data: ", f, StringComparison.Ordinal));
        var events = frames.Select(f => JsonNode.Parse(f["data: ".Length..])!).ToList();
        Assert.Equal(
            ["RUN_STARTED", "TEXT_MESSAGE_START", "TEXT_MESSAGE_CONTENT", "TEXT_MESSAGE_END", "RUN_FINISHED"],
            events.Select(e => e["type"]!.GetValue<string>()).Distinct());
        var deltas = events.Where(e => e["type"]!.GetValue<string>() == "TEXT_MESSAGE_CONTENT").ToList();
        Assert.True(deltas.Count > 1);
        Assert.Equal(expected["summary"]!.GetValue<string>(), string.Concat(deltas.Select(d => d["delta"]!.GetValue<string>())));
        Assert.True(JsonNode.DeepEquals(expected, events[^1]["result"]));
    }

    [Fact]
    public async Task WriteAsync_FlushesFirstDeltaBeforeLastIsProduced()
    {
        using var lastDeltaGate = new SemaphoreSlim(0);
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        await using var app = builder.Build();
        app.MapGet("/stream", (HttpContext context) => ToolStreamWriter.WriteAsync(
            context.Response, GatedDeltas(lastDeltaGate), new { summary = "one two" }, context.RequestAborted));
        await app.StartAsync();

        using var client = app.GetTestClient();
        using var response = await client.GetAsync(new Uri("/stream", UriKind.Relative), HttpCompletionOption.ResponseHeadersRead);
        using var reader = new StreamReader(await response.Content.ReadAsStreamAsync());

        string? line;
        do
        {
            line = await reader.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(10));
        }
        while (line is not null && !line.Contains("TEXT_MESSAGE_CONTENT", StringComparison.Ordinal));
        Assert.Contains("\"delta\":\"one \"", line, StringComparison.Ordinal);

        lastDeltaGate.Release();
        var rest = await reader.ReadToEndAsync().WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Contains("\"delta\":\"two\"", rest, StringComparison.Ordinal);
        Assert.Contains("\"result\":{\"summary\":\"one two\"}", rest, StringComparison.Ordinal);
    }

    private static IEnumerable<string> GatedDeltas(SemaphoreSlim gate)
    {
        yield return "one ";
        gate.Wait(TimeSpan.FromSeconds(30));
        yield return "two";
    }

    [Fact]
    public async Task CheckEndpoint_AcceptJson_ReturnsBufferedJson()
    {
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, new Uri("/interactions/check", UriKind.Relative))
        {
            Content = JsonContent.Create(new { medicationA = "warfarin", medicationB = "aspirin" }),
        };
        request.Headers.Accept.ParseAdd("application/json");
        using var response = await client.SendAsync(request);
        response.EnsureSuccessStatusCode();

        Assert.Equal("application/json", response.Content.Headers.ContentType!.MediaType);
    }

    [Fact]
    public async Task OpenApiDocument_StreamingAddsNoPaths()
    {
        using var client = factory.CreateClient();
        var document = JsonNode.Parse(await client.GetStringAsync(new Uri("/openapi/v1.json", UriKind.Relative)))!;

        Assert.Equal(["/interactions/check"], document["paths"]!.AsObject().Select(p => p.Key));
    }
}
