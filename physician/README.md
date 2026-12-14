# Dragon Copilot for Physician Extension Samples

Welcome! This section contains sample code and documentation for building **Dragon Copilot for Physicians** extensions. You can read, play with, or adapt from these samples to create your own extensions.

## 📚 Contents

- [Dragon Copilot Extension Samples](#dragon-copilot-extension-samples)
    - [📝 Overview](#-overview)
    - [🚀 Getting Started](#-getting-started)
    - [️ Tools](#️-tools)

## 📝 Overview

Key resources:

- [Shared Platform Documentation](../doc/) — Authentication guides and resources common across all products
- Sample [`Physician Workflow`](src/samples/) with best practices
- **Conversational tools (Public Preview)** — [OpenAPI and Copilot Studio tools](CONVERSATIONAL.md) the Dragon Copilot assistant calls during a conversation, using manifest schema [`0.4.0-preview.2`](manifest/0.4.0-preview.2/) and the [conversational samples](src/samples/DragonCopilot/Conversational/). See [Streaming responses](CONVERSATIONAL-STREAMING.md) to show text while a tool runs.
- [`physician-extensibility-api.yaml`](physician-extensibility-api.yaml) — the Dragon Extensibility API contract (OpenAPI, version 1.2.0) for `POST /v1/process`, with the Dragon Standard Payload (DSP) schemas in [`dsp-0.1.json`](dsp-0.1.json)
- CLI tools to initialize & package both **Extensions** and **Clinical Application Connectors**

### Extensions vs. Clinical Application Connectors

| Type                               | Description                                                                            | Use Case                                                   |
| ---------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **Physician Workflow**             | Custom AI-powered extensions with automation scripts, event triggers, and dependencies | Extend Dragon Copilot with custom clinical data processing |
| **Conversational tool (Public Preview)** | OpenAPI REST API or Copilot Studio agent that the assistant calls on intent (schema `0.4.0-preview.2`) | Give Dragon Copilot conversational access to your data or actions |
| **Clinical Application Connector** | EHR integrations and API connectors that interface with clinical applications          | Connect Dragon Copilot to external clinical systems        |

## 🚀 Getting Started

Follow the [Quickstart Guide](QUICKSTART.md) for a self-contained, end-to-end walkthrough from setting up your dev environment to testing your extension inside Dragon Copilot.

For repo setup, cloning instructions, and contributing guidelines, see the [root README](../README.md).

## 🛠️ Tools

See the [Dragon Copilot CLI](../tools/dragon-copilot-cli/README.md) for tools to initialize, generate manifests, validate, and package physician extensions and clinical application connectors.
