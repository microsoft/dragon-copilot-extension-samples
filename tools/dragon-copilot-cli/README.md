# Dragon Copilot CLI

The `dragon-copilot` CLI allows you to generate, validate, and package manifests for Dragon Copilot Physician Workflows, Radiologists Workflows, and Clinical Application Connectors.

## Installation

### Option 1: Download standalone binary (Recommended)

Download the latest release for your platform from the [Releases page](../../releases). The binary is a self-contained executable—no Node.js installation required.

| Platform | Binary                   |
| -------- | ------------------------ |
| Windows  | `dragon-copilot-win.exe` |
| macOS    | `dragon-copilot-macos`   |
| Linux    | `dragon-copilot-linux`   |

After downloading, rename the binary to `dragon-copilot` (or `dragon-copilot.exe` on Windows) and add it to your system PATH:

**Windows (PowerShell)**

```powershell
# Move the binary to a directory already on your PATH, or create one and add it:
New-Item -ItemType Directory -Force "$env:USERPROFILE\.dragon-copilot"
Move-Item dragon-copilot-win.exe "$env:USERPROFILE\.dragon-copilot\dragon-copilot.exe"
[Environment]::SetEnvironmentVariable('Path', "$env:USERPROFILE\.dragon-copilot;$([Environment]::GetEnvironmentVariable('Path', 'User'))", 'User')
```

**macOS / Linux**

```bash
# Move the binary to a directory on your PATH:
chmod +x dragon-copilot-*
sudo mv dragon-copilot-* /usr/local/bin/dragon-copilot
```

Verify the installation:

```bash
dragon-copilot --help
```

### Option 2: Build from source

For contributors or local development, build from the repository. Requires [Node.js](https://nodejs.org/) `^22.22.2 || ^24.15.0 || >=26.0.0`; CI and the release binaries use Node.js 24.

```powershell
cd tools/dragon-copilot-cli
npm install
npm run build
npm link
```

This exposes the `dragon-copilot` command globally for local development.

#### Refresh an existing global install

If you already linked a previous version, relink to pick up the latest changes:

```powershell
npm unlink -g dragon-copilot
npm link
```

Run `npm unlink -g dragon-copilot` only once per workstation; subsequent rebuilds just need `npm run build && npm link`.

## Commands

| Domain     | Command Example                                       | Description |
|------------|--------------------------------------------------------|-------------|
| Physician  | `dragon-copilot physician init`                        | Interactive wizard that generates an extension manifest (latest schema by default; `--schema-version` to pick another) |
| Physician  | `dragon-copilot physician generate --template note-analysis` | Generate a manifest from a template (`note-analysis`, `speech-analysis`; 0.3.0 and 0.4.0-preview.2 also have `note-suggestions`, `audio-analysis`; 0.4.0-preview.2 adds `openapi`, `copilot-studio`) or interactively with `--interactive` |
| Physician  | `dragon-copilot physician init --schema-version 0.4.0-preview.2 --type OpenAPI` | Conversational tool manifest (Public Preview). `--type` is `OpenAPI`, `CopilotStudio` or `DragonAPI` |
| Physician  | `dragon-copilot physician validate ./extension.yaml`   | Validates the manifest against the JSON schema for its `schemaVersion` + business rules |
| Physician  | `dragon-copilot physician migrate ./extension.yaml`    | Upgrades a manifest to the latest schema version (writes `extension.migrated.yaml`; see options below) |
| Physician  | `dragon-copilot physician versions`                    | Lists supported physician manifest schema versions |
| Physician  | `dragon-copilot physician package`                     | Produces a zip containing the manifest and any included files |
| Radiologists | `dragon-copilot radiologists init`                     | Interactive wizard that scaffolds a radiologists extension manifest |
| Radiologists | `dragon-copilot radiologists generate --template quality-check -o extension.yaml` | Generate a quality check manifest from the built-in template |
| Radiologists | `dragon-copilot radiologists generate --template pre-draft-report -o extension.yaml` | Generate a pre-draft report (`partnerInitiated`) manifest from the built-in template |
| Radiologists | `dragon-copilot radiologists generate --interactive` | Add a tool to an existing manifest, or scaffold a new one, by answering prompts |
| Radiologists | `dragon-copilot radiologists validate ./extension.yaml` | Validates the radiologists manifest against JSON schema + business rules |
| Radiologists | `dragon-copilot radiologists package`                  | Produces a zip containing the radiologists manifest and any included files |
| Connector  | `dragon-copilot connector init`                          | Clinical Application Connector manifest wizard (publisher metadata, authentication, web launch, and context retrieval) |
| Connector  | `dragon-copilot connector generate --template custom`    | Generates a connector manifest from `ehr-integration`, `api-connector`, `data-sync`, or `custom` |
| Connector  | `dragon-copilot connector validate ./extension.yaml`   | Validates Clinical Application Connector manifests |
| Connector  | `dragon-copilot connector package`                     | Produces a zip containing the manifest and any included files |

Use `dragon-copilot --help` or `dragon-copilot <domain> --help` for additional options.

## Physician Manifest Schema Versions

Physician manifests declare their format with a top-level `schemaVersion` field.

- **No `schemaVersion`**: validated against the original (legacy) schema. Still accepted, but `validate` suggests migrating.
- **A supported version** (e.g. `0.3.0`): validated against that version's schema.
- **`0.4.0-preview.2`** (Public Preview): adds conversational tools (`OpenAPI`, `CopilotStudio`) alongside `DragonAPI`. It's a preview, so it's never the default; opt in with `--schema-version 0.4.0-preview.2` or `migrate --to 0.4.0-preview.2`. See [physician/CONVERSATIONAL.md](../../physician/CONVERSATIONAL.md).
- **Anything else**: rejected as an unsupported schema version.

`init` and `generate` create manifests for the latest version by default. Pass `--schema-version <version>` (or `--schema-version legacy`) to target another one. When `generate --interactive` adds a tool to an existing manifest, it always uses that manifest's version.

For `0.3.0`, the interactive prompts also cover captions, `triggers`, a `timeout` (defaults to 60 seconds and is always written, because the platform uses 5 when it's omitted), EHR context (`application/fhir.ehr-context+json` with `include` sections, plus an optional supplemental context input), adaptive card content inputs, marking inputs optional (`required: false`), and fire-and-forget tools with no outputs.

`migrate <file>` upgrades a manifest and validates the result before writing it. The source manifest must already be valid for its own version, and nothing is written while any item still needs attention (for example an unrecognized trigger or `data` value). Comments and anchors from the original file are preserved.

| Option | Behavior |
|--------|----------|
| `--to <version>` | Target version (default: latest) |
| `--in-place` | Overwrite the input file instead of writing `<name>.migrated.yaml` |
| `--dry-run` | Print the migrated manifest and the list of changes without writing |
| `--non-interactive` | Use inferred captions (from names) and triggers instead of prompting |

Migrating from the original format to `0.3.0` adds `schemaVersion` and captions, adds `type: DragonAPI` and `timeout: 60` to each tool, converts `trigger` to `triggers` (`AutoRun` → `DataAvailable`, `AdaptiveCardAction` → `ExplicitRequest`, unset → `DataAvailable`), and replaces deprecated `data` fields with `content-type` (`DSP/*` input values map to their DSP content types; the output value `DSP` maps to `application/vnd.ms-dragon.dsp+json`). Names that start with a digit must be renamed; interactive mode prompts for a new name.

Migrating from `0.3.0` to `0.4.0-preview.2` only updates `schemaVersion`; existing `DragonAPI` tools are unchanged. Add conversational tools afterwards with `generate --interactive`.

`validate` and `package` print warnings (for example, an all-zero placeholder `auth.tenantId` from a template) without failing. `package` refuses an `--output` path that would overwrite the manifest or an included file.

## Clinical Application Connector

See the root-level [Connector documentation](../../connector/README.md) for connector concepts and the [Connector Quickstart](../../connector/QUICKSTART.md) for every interactive question, default, validation rule, conditional branch, review step, and manifest field mapping.

## Development Notes

- Shared helpers now live under `src/common`, keeping the CLI self-contained without external workspaces.
- `src/domains/radiologists/manifest/` is the **pure manifest core** — manifest types, templates, selectable values, and assembly. It must stay free of prompts, filesystem access, `process.exit`, and any dependency other than `js-yaml`: the Extensions Sandbox (`radiologists/tools/extensions-sandbox`) syncs the folder in verbatim to power its "Dragon Copilot CLI" wizard, so both surfaces emit identical manifests. Adding a CLI-only import there breaks the sandbox build.
- `npm run build` emits compiled JS plus copies schemas/resources into `dist/`.
- Expected errors print `Error: <message>` and exit 1. Pass `--debug` (or `--verbose`, or set `DEBUG`) to also print the stack trace.
- `npm test` covers physician (including 0.4.0-preview.2 conversational tools), radiologists, and connector flows (command registration, schema validation, manifest generation, CLI integration).

## Versioning & Releases

The git tag is the single source of truth for the CLI version. The `version` field in `package.json` is a placeholder (`0.0.0-dev`) — CI injects the real version from the tag at build time.

### Cutting a release

1. **Merge** your changes to `main`.
2. **Tag the commit** you want to release with a `cli/v` prefix following [semver](https://semver.org/):
    ```bash
    git tag cli/v0.1.0 main
    git push origin cli/v0.1.0
    ```
3. CI automatically:
    - Sets the version in `package.json` from the tag
    - Builds and bundles the CLI
    - Produces standalone binaries for Windows, macOS, and Linux
    - Publishes them to [GitHub Releases](../../releases)

### Local dev builds

When running from source (`npm link`), the CLI reports `0.0.0-dev` to distinguish dev builds from official releases.

## Troubleshooting

- **CLI Not Found**: Ensure `npm link` completes without error and your Node install adds the npm global bin directory to PATH.
- **Process Exit during Tests**: Tests set `process.exitCode` and mock logging. If you add new commands, ensure they don’t call `process.exit()` directly in unit scenarios.
- **Schema Errors**: Check the `src/schemas/*.json` files for the latest manifest requirements.
