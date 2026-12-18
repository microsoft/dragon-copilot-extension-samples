// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

using System.Text.Json;
using Microsoft.AspNetCore.Http;

namespace SampleConversational.OpenApi.Web.Services;

/// <summary>
/// Writes a tool result as Server-Sent Events in the AG-UI format: <c>TEXT_MESSAGE_CONTENT</c> deltas that
/// Dragon Copilot shows to the clinician as they arrive, then <c>RUN_FINISHED</c> whose <c>result</c> is the
/// full JSON response. Dragon Copilot applies the manifest's <c>customExtractors</c> (including Evidence Link)
/// to that result, exactly as to a buffered response. See physician/CONVERSATIONAL-STREAMING.md.
/// </summary>
public static class ToolStreamWriter
{
    /// <summary>
    /// SSE media type. A request whose <c>Accept</c> header lists it gets a streamed response.
    /// </summary>
    public const string EventStreamMediaType = "text/event-stream";

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    /// <summary>
    /// True when the request's <c>Accept</c> header lists <c>text/event-stream</c>.
    /// </summary>
    public static bool AcceptsEventStream(HttpRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        return request.GetTypedHeaders().Accept.Any(a =>
            a.MediaType.Equals(EventStreamMediaType, StringComparison.OrdinalIgnoreCase) && a.Quality is not 0);
    }

    /// <summary>
    /// Streams <paramref name="deltas"/> as AG-UI text events, flushing each one, then finishes the run with
    /// <paramref name="result"/>, the same object the operation returns without streaming.
    /// </summary>
    public static async Task WriteAsync<T>(HttpResponse response, IEnumerable<string> deltas, T result, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(response);
        ArgumentNullException.ThrowIfNull(deltas);

        response.ContentType = EventStreamMediaType;
        response.Headers.CacheControl = "no-cache";

        var threadId = Guid.NewGuid().ToString("N");
        var runId = Guid.NewGuid().ToString("N");
        var messageId = Guid.NewGuid().ToString("N");

        await WriteEventAsync(response, new { type = "RUN_STARTED", threadId, runId }, cancellationToken).ConfigureAwait(false);
        await WriteEventAsync(response, new { type = "TEXT_MESSAGE_START", messageId, role = "assistant" }, cancellationToken).ConfigureAwait(false);
        foreach (var delta in deltas)
        {
            await WriteEventAsync(response, new { type = "TEXT_MESSAGE_CONTENT", messageId, delta }, cancellationToken).ConfigureAwait(false);
        }

        await WriteEventAsync(response, new { type = "TEXT_MESSAGE_END", messageId }, cancellationToken).ConfigureAwait(false);
        await WriteEventAsync(response, new { type = "RUN_FINISHED", threadId, runId, result }, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>
    /// Splits <paramref name="text"/> into words, each keeping its trailing space, so the deltas join back to
    /// the original text. A real service would yield its model's tokens instead.
    /// </summary>
    public static IEnumerable<string> Words(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        var start = 0;
        for (var i = 0; i < text.Length; i++)
        {
            if (text[i] == ' ')
            {
                yield return text[start..(i + 1)];
                start = i + 1;
            }
        }

        if (start < text.Length)
        {
            yield return text[start..];
        }
    }

    private static async Task WriteEventAsync<T>(HttpResponse response, T payload, CancellationToken cancellationToken)
    {
        var data = JsonSerializer.Serialize(payload, JsonOptions);
        await response.WriteAsync($"data: {data}\n\n", cancellationToken).ConfigureAwait(false);
        await response.Body.FlushAsync(cancellationToken).ConfigureAwait(false);
    }
}
