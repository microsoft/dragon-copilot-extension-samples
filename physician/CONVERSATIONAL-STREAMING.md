# Streaming responses from Conversational Extensions

> **Public Preview.** Applies to manifest schema `0.4.0-preview.2` (`IntentDriven` tools). See [CONVERSATIONAL.md](CONVERSATIONAL.md) for the overall flow.

While your tool runs, Dragon Copilot can show the clinician its text as it is produced, instead of waiting for the full response. This guide covers what you need to do for each tool type.

| Tool type | What you do | Status |
| --- | --- | --- |
| [`CopilotStudio`](#copilot-studio) | Nothing. Prose replies stream automatically. | Public Preview |
| [`OpenAPI`](#openapi) | Return a streamed response (`text/event-stream`, JSON Lines or JSON text sequences) from the same operation. No spec change. | Preview, **pending platform enablement** |

MCP and A2A tools aren't covered: neither is a supported tool type in schema `0.4.0-preview.2`.

## Contents

- [What the clinician sees](#what-the-clinician-sees)
- [Copilot Studio](#copilot-studio)
- [OpenAPI](#openapi)
- [Limits and privacy](#limits-and-privacy)
- [Testing](#testing)

## What the clinician sees

| Shown while the tool runs | Source |
| --- | --- |
| **Text** | Text from your tool, in order, as it arrives. |
| **Inner tool calls** | The name and status (`started`, `completed`, `failed`) of tools your tool calls itself. Arguments and results are never shown. |

The final answer is built from your tool's complete result. If your stream carries the full JSON response (see [Result](#result)), `customExtractors` (`Response Text`, `Evidence Link`) and citations work as without streaming, and streaming changes only when the clinician first sees text.

If Dragon Copilot can't read your stream (no recognized frame, or an invalid frame at any point), it reads the response to the end and processes it like a non-streaming response. Text already shown stays, and the final answer comes from that result. An error frame, a dropped connection, the timeout or the size limit fails the tool call.

Streaming is rolling out gradually; until it reaches you, tools run buffered.

## Copilot Studio

You don't configure anything. Dragon Copilot classifies each reply from your agent by its first non-blank characters:

| Reply starts with | Treated as | Streamed? |
| --- | --- | --- |
| `{`, `[` or a ```` ``` ```` code fence | Structured (JSON) | No. Only the final result is used, so partial JSON is never shown. |
| Anything else | Prose | Yes. |

- Message content typed `application/json` is never streamed; it still reaches the final result.
- Citations come from the reply's annotations (or the structured output's claim-to-evidence links), as without streaming.
- Calls made by your agent's own tools or actions appear as inner tool calls (name and status only).

To get streaming, have your agent answer in prose. To keep a reply from streaming, start it with JSON.

## OpenAPI

> [!IMPORTANT]
> **Preview, pending platform enablement.** Dragon Copilot doesn't yet request streamed responses from customer OpenAPI tools, pending a platform update. Until then, your operation is called as today and its JSON response is used. Building streaming support now is safe: the same operation keeps working buffered.

Streaming is negotiated per request with standard HTTP headers. Your OpenAPI document doesn't change: no extension property, no extra path.

1. Dragon Copilot calls your operation (same method, URL, body and headers as today) with:

   ```http
   Accept: text/event-stream, application/jsonl, application/x-ndjson, application/json-seq, application/json, */*;q=0.1
   ```

2. Your response's `Content-Type` decides how it is read:

   | Response `Content-Type` | Read as |
   | --- | --- |
   | `text/event-stream` | Server-Sent Events. If the first non-blank line starts with `{` or `[`, it is read as JSON Lines instead. |
   | `application/jsonl`, `application/x-ndjson` | JSON Lines: one JSON object per line. |
   | `application/json-seq` | JSON text sequences ([RFC 7464](https://www.rfc-editor.org/rfc/rfc7464)): each record starts with `0x1E`. |
   | Anything else (including `application/json`) | Buffered, as today. |

3. Each frame is one of the formats below. Use one format per response.

### Frame formats

**AG-UI events.** Recommended for agent-style services that produce text. See [AG-UI](https://docs.ag-ui.com/).

| AG-UI event | Becomes |
| --- | --- |
| `TEXT_MESSAGE_CONTENT`, `TEXT_MESSAGE_CHUNK` (`delta`) | Text shown to the clinician |
| `TOOL_CALL_START` (`toolCallId`, `toolCallName`) | Inner tool call `started` |
| `TOOL_CALL_END` (`toolCallId`) | Inner tool call `completed` |
| `RUN_ERROR` | The tool call fails. Your error message isn't shown. |
| `RUN_FINISHED` (`result`) | The result, when `result` is a JSON object. See [Result](#result). |
| `STATE_SNAPSHOT` (`snapshot`) | The result, when `snapshot` is a JSON object and `RUN_FINISHED` has none. The last one wins. |
| Other lifecycle events | Ignored. The stream ends when your response ends. |

```text
data: {"type":"RUN_STARTED","threadId":"t1","runId":"r1"}

data: {"type":"TEXT_MESSAGE_CONTENT","messageId":"m1","delta":"Warfarin + aspirin: "}

data: {"type":"TEXT_MESSAGE_CONTENT","messageId":"m1","delta":"major interaction. Concurrent use increases bleeding risk."}

data: {"type":"RUN_FINISHED","threadId":"t1","runId":"r1","result":{"summary":"Warfarin + aspirin: major interaction. Concurrent use increases bleeding risk.","severity":"major","sources":[{"title":"Sample interaction reference","url":"https://example.com/interactions"}]}}

```

**OpenAI chat-completion chunks.** `choices[].delta.content` becomes text; `data: [DONE]` ends the stream.

#### Result

With AG-UI, send your full JSON response, exactly as your buffered response, as `RUN_FINISHED.result` (or the last `STATE_SNAPSHOT.snapshot`). Every `customExtractors` mapping, including `Evidence Link`, applies to it.

Without it (and always with OpenAI chunks), only the streamed text is used: it's placed at your `Response Text` path, so `Evidence Link` and other mappings find nothing and citations are lost.

**Snapshots.** Recommended when your tool returns structured JSON. Each frame is the full response object so far, and the last frame is the result, exactly as your buffered JSON response:

```text
data: {"summary":"Warfarin + aspirin: ","severity":"major","sources":[{"title":"Sample interaction reference","url":"https://example.com/interactions"}]}

data: {"summary":"Warfarin + aspirin: major interaction.","severity":"major","sources":[{"title":"Sample interaction reference","url":"https://example.com/interactions"}]}

data: {"summary":"Warfarin + aspirin: major interaction. Concurrent use increases bleeding risk.","severity":"major","sources":[{"title":"Sample interaction reference","url":"https://example.com/interactions"}]}

```

- Only the field your operation maps to `Response Text` in `customExtractors` is streamed (`$.summary` above). Without a `Response Text` mapping, nothing is shown until the call completes.
- That field streams while each frame's value is a string that extends the previous one. If it's rewritten or isn't a string, no more text is streamed, and the final answer still uses the last frame.
- The field may first appear in a later frame.
- Because the last frame is the result, all `customExtractors` (including `Evidence Link`) work as without streaming.

### Rules

- Flush after each frame, and disable response buffering or compression in any proxy in front of your service.
- Blank lines, SSE comments (`: keep-alive`) and unknown event types are skipped; use them for heartbeats.
- If no frame matches a format, or a frame is invalid or mixes formats (before or after text is shown), the response is read to the end and processed like a non-streaming response. For `text/event-stream` and `application/x-ndjson`, the last non-empty line of the body is the result; for other types, the whole body is.
- The tool call fails on an error frame (`RUN_ERROR`), a dropped connection or truncated body, the 300-second timeout, or the response size limit.
- Return validation and authentication errors as normal HTTP errors (`4xx`/`5xx` with JSON), not as streams. Non-`2xx` responses are handled as today.
- Authentication is unchanged: validate the same bearer token on the same operation. See [How Dragon Copilot calls your tool](CONVERSATIONAL.md#how-dragon-copilot-calls-your-tool).

### Sample

The [OpenAPI sample](src/samples/DragonCopilot/Conversational/OpenApi/README.md#streaming) streams `checkDrugInteraction` as AG-UI events over SSE when `Accept` lists `text/event-stream`. Its [`ToolStreamWriter`](src/samples/DragonCopilot/Conversational/OpenApi/SampleConversational.OpenApi.Web/Services/ToolStreamWriter.cs) sends `summary` word by word as `TEXT_MESSAGE_CONTENT` deltas, then `RUN_FINISHED` with the buffered JSON as `result`, so the manifest's `$.summary` and `$.sources[*].url` extractors are unchanged.

## Limits and privacy

| Limit | Value |
| --- | --- |
| Total stream duration | 300 seconds |
| Single frame | 10 MiB |
| Inner tool calls per call | 50 |
| Inner tool call `id` | 128 characters |
| Inner tool call `name` | 60 printable characters |

For registration limits (OpenAPI `info.title`, `operationId`, tool names), see [Limits and naming rules](CONVERSATIONAL.md#-limits-and-naming-rules).

- Each inner tool call `id` reports `started` once. Calls still open when the stream ends are closed as `completed` (or `failed` if the tool failed).
- Inner tool call arguments and results are never shown or logged. Don't put PHI in tool call names or ids.
- Streamed text is shown to the clinician: send only what you'd put in the final answer.

## Testing

1. Run your service locally and request a stream directly:

   ```bash
   curl -N -X POST http://localhost:5191/interactions/check \
     -H "Content-Type: application/json" \
     -H "Accept: text/event-stream, application/jsonl, application/x-ndjson, application/json-seq, application/json, */*;q=0.1" \
     -d '{"medicationA":"warfarin","medicationB":"aspirin"}'
   ```

   Check that frames arrive incrementally (`-N` turns off curl's buffering), that the `Content-Type` is one of the streamed types, and that the result matches the buffered response (`RUN_FINISHED.result` for AG-UI, the last frame for snapshots).

2. Request with `Accept: application/json` and check that the buffered response is unchanged.
3. In Dragon Copilot, ask one of your test prompts and check that text appears before the answer completes. For Copilot Studio, check that prose replies stream and JSON replies don't.
4. Keep running the [evaluation kit](tools/conversational-eval/README.md): streaming doesn't change which tool is called.
