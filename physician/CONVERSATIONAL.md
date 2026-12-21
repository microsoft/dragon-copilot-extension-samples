# Dragon Copilot Conversational Extensions

Conversational extensions let Dragon Copilot call **your** tools and agents while a clinician talks to it. Dragon Copilot reads your tools' descriptions, decides when a tool is relevant to the user's request (`IntentDriven` trigger), calls it, and blends the result into its answer. Which description it reads depends on the tool type; see [Writing tool descriptions](TOOL-DESCRIPTIONS.md).

In this guide, **intent** means what the clinician is asking for in the current turn (for example "what's the normal potassium range?"). An `IntentDriven` tool is called when Dragon Copilot judges, from that request and the tool's descriptions, that the tool can help answer it.

> **Public Preview.** Conversational extensions use the Public Preview manifest schema [`0.4.0-preview.2`](../tools/dragon-copilot-cli/src/schemas/physician/physician-extension-manifest-schema-0.4.0-preview.2.json). Fields and behavior may change before general availability.

## 📚 Contents

- [Integration types](#-integration-types)
- [Manifest schema 0.4.0-preview.2](#-manifest-schema-040-preview2)
- [Limits and naming rules](#-limits-and-naming-rules)
- [Samples](#-samples)
- [CLI](#️-cli)
- [How Dragon Copilot calls your tool](#how-dragon-copilot-calls-your-tool)
- [Onboarding](#-onboarding)
- [Writing tool descriptions](TOOL-DESCRIPTIONS.md)
- [Streaming responses](CONVERSATIONAL-STREAMING.md)
- [Evaluating your extension end to end](tools/conversational-eval/README.md)
- [Quick start](src/samples/DragonCopilot/Conversational/README.md)

## 🧩 Integration types

| Type | You provide | Sample |
| --- | --- | --- |
| **OpenAPI** | A REST API with an OpenAPI 3.x description (`specUrl` or inline `specString`). | [`src/samples/DragonCopilot/Conversational/OpenApi`](src/samples/DragonCopilot/Conversational/OpenApi/README.md) (C# / ASP.NET Core) |
| **CopilotStudio** | A published [Microsoft Copilot Studio](https://learn.microsoft.com/microsoft-copilot-studio/) agent. | [`src/samples/DragonCopilot/Conversational/CopilotStudio`](src/samples/DragonCopilot/Conversational/CopilotStudio/README.md) (manifest + setup guide) |

These samples cover the OpenAPI and CopilotStudio integration types.

### How a call flows

```mermaid
sequenceDiagram
    participant C as Clinician
    participant D as Dragon Copilot
    participant T as Your tool (OpenAPI / Copilot Studio)
    C->>D: "What's the normal range for potassium?"
    D->>D: Select tool by its descriptions (IntentDriven)
    D->>T: Call tool + runtimeParamBindings (e.g. locale, correlationId)
    T-->>D: Result
    D->>D: customExtractors → Response Text / Evidence Link
    D-->>C: Answer with evidence
```

## 📐 Manifest schema 0.4.0-preview.2

- Schema: [`physician-extension-manifest-schema-0.4.0-preview.2.json`](../tools/dragon-copilot-cli/src/schemas/physician/physician-extension-manifest-schema-0.4.0-preview.2.json)
- **Field reference** (every field, trigger, content type, binding source/target and extractor): [`manifest/0.4.0-preview.2/README.md`](manifest/0.4.0-preview.2/README.md)
- Annotated example (both types): [`manifest/0.4.0-preview.2/manifest-example.yaml`](manifest/0.4.0-preview.2/manifest-example.yaml)

A manifest opts in by declaring `schemaVersion: 0.4.0-preview.2`; manifests declaring `0.3.0` keep using the GA (0.3.0) schema, so existing Workflow (`DragonAPI`) manifests and [Radiologists](../radiologists/) extensions do not change unless you move them to 0.4.0-preview.2.

### What's new vs. 0.3.0

| Change | Notes |
| --- | --- |
| `customExtractors` | Map JSON paths in a result to `Response Text`, `Evidence Link`, `Evidence Title`, `Evidence Snippet`, … |
| `specString` | Inline OpenAPI document as an alternative to `specUrl`. |
| `isExclusive` | When `true`, the tool's result is not blended with other tools in the same response. |
| `runtimeParamBindings` | Send platform runtime values (transcript, locale, conversationId, correlationId, …) to the tool without the model retyping them. |
| `IntentDriven` trigger | New trigger value for conversational tools. |
| New tool types | `OpenAPI`, `CopilotStudio`, each with its own fields (see below). |

### Breaking changes when moving a 0.3.0 manifest to 0.4.0-preview.2

| Change | Effect |
| --- | --- |
| `schemaVersion` | Must be `0.4.0-preview.2`. |
| `timeout` minimum raised from 3 to 5 | A tool with `timeout: 3` or `timeout: 4` no longer validates. Allowed range is 5–60 seconds. |
| Trigger/type alignment | `DragonAPI` tools accept only `DataAvailable` / `ExplicitRequest` (`IntentDriven` is rejected); every other type accepts only `IntentDriven`. 0.3.0 had no `IntentDriven`, so valid 0.3.0 triggers are unaffected. |
| Type-specific fields | Each field is accepted only on the tool types that use it. For example, `DragonAPI` tools reject `expose`, `specUrl`, `customExtractors`, `runtimeParamBindings`, `isExclusive` and `environmentId`, and conversational tools reject `inputs` / `outputs`. Unknown tool fields are rejected, as in 0.3.0. |

### Common tool fields

| Field | Required | Notes |
| --- | --- | --- |
| `name` | ✅ | Unique in the manifest; lowercase, digits, hyphens; at most 60 characters. See [Limits and naming rules](#-limits-and-naming-rules). |
| `caption` | ✅ | Display name. |
| `description` | ✅ | What the tool does. `CopilotStudio`: the whole selection description. `OpenAPI`: short server notes shared by all the server's operations, given to the model once per server (at most 1000 characters); each OpenAPI operation's own description and parameters decide when it is called. See [Writing tool descriptions](TOOL-DESCRIPTIONS.md). |
| `type` | ✅ | `OpenAPI` or `CopilotStudio`. |
| `triggers` | ✅ | `[IntentDriven]` for conversational tools. |
| `timeout` | | Seconds, 5–60 (default 5). |
| `isExclusive` | | Don't blend with other tools. |

### Type-specific fields

| Field | OpenAPI | CopilotStudio |
| --- | --- | --- |
| `specUrl` / `specString` | ✅ one of | — |
| `expose` | operationIds | — |
| `customExtractors` | keyed by operationId | — |
| `runtimeParamBindings` | keyed by operationId; `target`: `body` (default), `header` | flat list; `target`: `intent` (default), `sideChannel` |
| `environmentId`, `agentIdentifier` | — | ✅ |
| `cloud`, `agentType` | — | optional |

### Runtime parameter bindings

Bindings tell the platform to inject a runtime value into the outbound call. You only choose the **source**, the **target** and the **path**:

```yaml
runtimeParamBindings:
  extractOrders:             # OpenAPI operationId
    - source: transcript
      target: body           # request-body property
      path: transcript
      required: true         # most sources: skip the call when missing (see note on transcript below)
    - source: conversationId
      target: header         # HTTP request header
      path: X-Conversation-Id
```

Supported sources are listed in the schema (`RuntimeParamSource`). See the [full source and target tables](manifest/0.4.0-preview.2/README.md#runtime-parameter-bindings).

- `transcript` sends the transcript as a JSON **object** in Dragon Standard Payload (DSP) format: `{ "transcript": { "turns": [ { "index": 0, "speaker": "...", "text": "..." } ] } }`. `transcriptTurns` sends only the inner object (`{ "turns": [...] }`) for services that expect the turns without the wrapper. Neither is a plain string, so declare the parameter as an object.
- The transcript may be unavailable on a request (for example, before anything has been said). `required: true` does not guarantee a transcript value, so handle a missing transcript in your tool.
- Sources that carry PHI/EUII (for example `transcript`, `transcriptTurns`, `patientContext`, `mrn`) are treated as PHI/EUII by Dragon Copilot; handle them with the same care in your service and never log their values.

#### Bound fields and the model

Declare every bound field in your tool's contract (OpenAPI request-body property or header) as an **optional** field, so the contract is accurate for any client. For `OpenAPI` body and header targets, Dragon Copilot removes bound fields from the tool definition its model sees, ignores any value the model supplies for them, and sends the bound value instead. When the value is missing, an optional field is omitted; a field your spec marks as required receives the placeholder `N/A` if your schema accepts it, otherwise the call is not made. Do not mark a bound field as required in your spec unless it always has a value. Bindings cannot target reserved HTTP headers such as `Authorization`, `Cookie`, `Host` or `Content-Type`.

#### `organizationId`

`organizationId` is the caller's organization: either the DAC environment ID or the NCC (Nuance Command Center) organization GUID.

- Dragon Copilot supplies it from the client session. Your tool can't set or override it.
- It's an opaque string of up to 256 characters. Don't parse it or assume it's a GUID.
- It may be missing on a request, so bind it with `required: false` and handle its absence.
- It's an operational identifier, not PHI, so a tool with de-identification enabled can still receive it. It isn't a secret or an authorization signal: authorize calls with the Entra ID token (see [Authentication](../doc/Authentication.md)), not with this value.

```yaml
runtimeParamBindings:
  extractOrders:
    - source: organizationId
      target: header
      path: X-Organization-Id
      required: false
```

### Example: optional `patientContext`

All samples bind `patientContext` (the current patient context, a JSON object) with `required: false`, so the call still runs when it is missing. It is **PHI**: log the source name only, never the value.

| Sample | Target | Path | Notes |
| --- | --- | --- | --- |
| [OpenAPI](src/samples/DragonCopilot/Conversational/OpenApi/) | `body` | `patientContext` | Optional request-body property, declared in the published OpenAPI document. `header` is also supported. |
| [Copilot Studio](src/samples/DragonCopilot/Conversational/CopilotStudio/) | `intent` | `patient_context` | Labelled value in the query sent to the agent. `sideChannel` is also supported. |

### Example: answer, evidence and citations (`customExtractors`)

`customExtractors` turns your JSON response into an answer with cited evidence cards. The full field reference is in [Custom extractors](manifest/0.4.0-preview.2/README.md#custom-extractors).

Response from operation `lookupGuidance`:

```json
{
  "answer": "Start metformin 500 mg once daily. [1] Recheck HbA1c in 3 months. [2]",
  "sources": [
    {
      "id": 1,
      "title": "Type 2 diabetes: initial therapy",
      "url": "https://example.org/guidelines/t2d-initial",
      "snippet": "Metformin is first-line therapy..."
    },
    {
      "id": 2,
      "title": "HbA1c monitoring",
      "url": "https://example.org/guidelines/hba1c",
      "snippet": "Recheck HbA1c every 3 months until at goal..."
    }
  ]
}
```

Manifest:

```yaml
customExtractors:
  lookupGuidance:
    - propertyPath: $.answer
      extractorType: Response Text
    - propertyPath: $.sources[*].id
      extractorType: Evidence Id
    - propertyPath: $.sources[*].url
      extractorType: Evidence Link
    - propertyPath: $.sources[*].title
      extractorType: Evidence Title
    - propertyPath: $.sources[*].snippet
      extractorType: Evidence Snippet
```

Result: two claims, `Start metformin 500 mg once daily.` citing evidence `1` and `Recheck HbA1c in 3 months.` citing evidence `2`. Each evidence card has a title, snippet and link.

Rules:

- **`[*]` groups fields per item.** Paths that share the same array element (`$.sources[0].id`, `.url`, `.title`) form one evidence item. A missing `$.` prefix is added for you.
- **`[id]` must match an `Evidence Id` value.** Markers such as `[1]`, `[1, 2]` or `[^1]` in the answer split it into claims, and each claim cites the evidence with those ids. Put the marker after the sentence it supports. Ids can be strings or integers; booleans are ignored. Evidence without an id gets a generated id and is attached to the last claim.
- **`Evidence Link` must start with `http://` or `https://`.** Other values (for example `ftp://` or a relative path) are dropped, so the card has no link. Use HTTPS links the clinician's browser can open.
- **`Response Text` must resolve to a non-empty string.** A path that resolves to an object, an array or `$` gives no answer. When the text is nested, point at the string itself: `$.content.text`, not `$.content`. Multiple matches are joined with new lines.
- **An empty answer means "not found".** If you declare `Response Text` and it yields no text, Dragon Copilot treats the call as having no answer, even if evidence was extracted. If no path matches at all, the raw response is used.

## 📏 Limits and naming rules

Dragon Copilot checks these when your extension is registered. Some aren't in the manifest schema, so `dragon-copilot physician validate` can pass and registration still fail. Keep names well under the limits.

### OpenAPI document

| Rule | Limit |
| --- | --- |
| `info.title` | Required, at most **30** characters. |
| `operationId` | Required on every operation, no whitespace, at most **30** characters. It names the tool the model sees. |
| `summary` (or `description`) | Required on every operation and not blank. It's the operation description the model reads. |
| Document | Valid OpenAPI (or Swagger) in JSON or YAML, not empty, at most **5 MB**. |
| `specUrl` | `https://`, publicly reachable without authentication, no redirects. |
| External `$ref` | `https://` JSON documents only, at most 1 MiB each, 8 documents and 8 levels of indirection. Internal `$ref`s are resolved first, so the rules above apply to referenced operations too. |

The 30-character limits apply to the OpenAPI document, not to the manifest.

### Manifest

| Field | Rule |
| --- | --- |
| `name` (extension) | Lowercase letter, then lowercase letters, digits or hyphens (`^[a-z][a-z0-9-]*$`). |
| `version` | `major.minor.patch`, digits only. |
| `auth.tenantId`, `environmentId` | GUID. |
| `tools[].name` | Same pattern as `name`, at most **60** characters, unique in the extension and across the tenant's tools. The schema doesn't check the length yet. |
| `tools[].description` (OpenAPI) | At most 1000 characters. |
| `timeout` | 5–60 seconds (default 5). |
| `runtimeParamBindings[].path` | 1–256 characters. For the `intent` target: letter or `_`, then letters, digits, `_` or `-`. |
| `caption`, `description`, `agentIdentifier`, `expose[]` items | Not empty. |

For streaming limits (duration, frame size, inner tool calls), see [Streaming responses](CONVERSATIONAL-STREAMING.md#limits-and-privacy).

## 🧪 Samples

| Sample | Run | Port |
| --- | --- | --- |
| [OpenAPI](src/samples/DragonCopilot/Conversational/OpenApi/README.md) | `dotnet run --project physician/src/samples/DragonCopilot/Conversational/OpenApi/SampleConversational.OpenApi.Web` | 5191 |
| [Copilot Studio](src/samples/DragonCopilot/Conversational/CopilotStudio/README.md) | Hosted in Copilot Studio | — |

Build and test the .NET sample:

```bash
dotnet test physician/src/samples/DragonCopilot/Conversational/SampleConversational.slnx
```

All sample data is synthetic and for demonstration only — not for clinical use.

## 🛠️ CLI

The [Dragon Copilot CLI](../tools/dragon-copilot-cli/README.md) supports conversational tools through the `physician` command group with `--schema-version 0.4.0-preview.2`:

```bash
dragon-copilot physician init --schema-version 0.4.0-preview.2 --type OpenAPI   # New extension.yaml
dragon-copilot physician generate --schema-version 0.4.0-preview.2 --template openapi   # Template (openapi | copilot-studio)
dragon-copilot physician validate extension.yaml   # Validates against the declared schemaVersion
dragon-copilot physician package                   # Validate + zip for upload
```

## How Dragon Copilot calls your tool

| Type | What Dragon Copilot calls | How to protect it |
| --- | --- | --- |
| `OpenAPI` | The operations in your spec, at the URL in the spec's `servers` entry, over HTTPS. | Require a Microsoft Entra ID app-only bearer token, as in the [OpenAPI sample](src/samples/DragonCopilot/Conversational/OpenApi/README.md#authentication). Keep `specUrl` reachable by Dragon Copilot. |
| `CopilotStudio` | Your published agent in the given `environmentId` and `cloud`. You host no endpoint. | Dragon Copilot calls the agent **on behalf of the signed-in clinician** (OBO), so the agent runs with the clinician's identity and permissions. Manage access to the agent in Copilot Studio. `auth.tenantId` is ignored for manifests whose tools are all `CopilotStudio`. |

The rest of this section applies to `OpenAPI` only. The OpenAPI sample follows the token-validation pattern in [Authentication](../doc/Authentication.md) and [Authentication Design](../doc/AuthenticationDesign.md):

- Validate the token signature, issuer (your `auth.tenantId` tenant) and audience (your app registration's client ID).
- Accept only app-only tokens (`idtyp` = `app`).
- Accept only the Dragon Copilot Extension Runtime as caller (`azp` or `appid` claim = `d9350f5d-71c2-46b9-b41d-3c5d51ffe6e8`). `OpenAPI` tools use the same service-to-service (app-only) flow as `DragonAPI` tools; see [Authentication Design](../doc/AuthenticationDesign.md).
- Keep authentication on in every deployed environment. The samples turn it off only in `Development`.

To show text to the clinician while your tool runs, see [Streaming responses](CONVERSATIONAL-STREAMING.md). Copilot Studio prose replies stream automatically; OpenAPI streaming is pending platform enablement.

## 🚀 Onboarding

1. Host your OpenAPI service on a public HTTPS endpoint (or publish your Copilot Studio agent).
2. Configure authentication — see [How Dragon Copilot calls your tool](#how-dragon-copilot-calls-your-tool) and [Authentication](../doc/Authentication.md).
3. `dragon-copilot physician package` to produce the upload package.
4. Upload (sideload) the package for your organization in the Dragon admin center, or publish it through the [marketplace](https://admin.healthplatform.microsoft.com/marketplace).
5. Ask Dragon Copilot one of the sample's test prompts.
6. Run your own list of clinician questions with the [evaluation kit](tools/conversational-eval/README.md) and tune your descriptions until the right tool is called. To automate the loop, give the kit's [agent skill](tools/conversational-eval/SKILL.md) to your favorite LLM coding agent.

Conversational extensions are in Public Preview: fields and behavior may change before general availability, so re-run `dragon-copilot physician validate` when the schema is updated.
