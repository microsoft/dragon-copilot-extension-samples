// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.OpenApi;
using SampleConversational.OpenApi.Web.Extensions;
using SampleConversational.OpenApi.Web.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddCustomAuthentication(builder.Configuration, builder.Environment);
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "Contoso Drug Interaction API",
        Version = "1.0.0",
        Description = "Sample OpenAPI conversational extension for Dragon Copilot. Synthetic data; not for clinical use.",
    });
});

// Behind a TLS-terminating proxy or ingress, honor X-Forwarded-Proto / X-Forwarded-Host so the
// published servers URL uses the external scheme and host. Only trusted proxies are honored:
// add yours to KnownProxies / KnownIPNetworks (loopback is trusted by default), or set PublicUrl.
builder.Services.Configure<ForwardedHeadersOptions>(options =>
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto | ForwardedHeaders.XForwardedHost);

var app = builder.Build();

app.LogAuthenticationState();
app.UseForwardedHeaders();

app.UseAuthentication();
app.UseAuthorization();

// The manifest's specUrl points at this document. Dragon Copilot reads the server URL and
// operationIds from it, so publish the externally reachable host in `servers`.
var publicUrl = app.Configuration["PublicUrl"];
app.UseSwagger(options =>
{
    options.RouteTemplate = "openapi/{documentName}.json";
    options.OpenApiVersion = OpenApiSpecVersion.OpenApi3_0;
    options.PreSerializeFilters.Add((document, request) =>
    {
        var url = string.IsNullOrWhiteSpace(publicUrl) ? $"{request.Scheme}://{request.Host}" : publicUrl;
        document.Servers = [new OpenApiServer { Url = url }];
    });
});

if (app.Environment.IsDevelopment())
{
    app.UseSwaggerUI(options => options.SwaggerEndpoint("/openapi/v1.json", "v1"));
}

app.MapGet("/health", () => Results.Ok(new { status = "healthy", timestamp = DateTime.UtcNow }))
    .AllowAnonymous()
    .ExcludeFromDescription();

// operationId "checkDrugInteraction" is what the manifest lists in `expose`,
// `customExtractors` and `runtimeParamBindings`.
app.MapPost("/interactions/check", async (
        [FromBody] DrugInteractionRequest request,
        [FromHeader(Name = "x-correlation-id")] string? correlationId,
        HttpContext context) =>
    {
        if (string.IsNullOrWhiteSpace(request.MedicationA) || string.IsNullOrWhiteSpace(request.MedicationB))
        {
            return Results.Problem("Both medicationA and medicationB are required.", statusCode: StatusCodes.Status400BadRequest);
        }

        var result = DrugInteractions.Check(request, correlationId);

        // Streaming is negotiated at runtime: the same operation answers with SSE when the caller's
        // Accept header lists text/event-stream (AG-UI text deltas, then this response as RUN_FINISHED.result),
        // and with plain JSON otherwise. The spec is unchanged.
        if (ToolStreamWriter.AcceptsEventStream(context.Request))
        {
            await ToolStreamWriter.WriteAsync(context.Response, ToolStreamWriter.Words(result.Summary), result, context.RequestAborted).ConfigureAwait(false);
            return Results.Empty;
        }

        return Results.Ok(result);
    })
    .WithName("checkDrugInteraction")
    .WithSummary("Check interactions between two medications.")
    // For OpenAPI tools, Dragon Copilot routes on this description and the parameter descriptions,
    // not on the manifest's tools[].description.
    .WithDescription("Checks whether two medications interact and how severe the interaction is. Use when the clinician asks whether two drugs can be taken together or are safe to combine. Do not use for dosing or for a single medication's side effects. If the clinician names more than two medications, call once per pair.")
    .Produces<DrugInteractionResponse>()
    .ProducesProblem(StatusCodes.Status400BadRequest)
    .RequireAuthorization(AuthenticationExtensions.RequiredClaimsPolicy);

await app.RunAsync().ConfigureAwait(false);

/// <summary>
/// Entry point (exposed for integration tests).
/// </summary>
public partial class Program;
