import { Router, Request, Response, NextFunction } from 'express';
import multer, { MulterError } from 'multer';
import yaml from 'js-yaml';
import { sessionStore } from '../store/session.js';
import { simulatedEnvironment } from '../store/simulated-environment.js';
import { getToolsForCapability } from '../utils/tool-metadata.js';
import { parseCapabilities } from '../utils/capabilities-parser.js';
import { callExtensionAsync, buildProcessRequest, canSendBearerToken, DEFAULT_EXTENSION_TIMEOUT_MS } from '../services/extension-client.js';
import { acquireToken, buildClaimChecks, AuthError } from '../services/auth.js';
import { validateToolInputs, validateToolResponse } from '../services/validation.js';
import { describeManifest, summarizeManifest, validateManifestDocument } from '../services/manifest-schema.js';
import { InvalidInputError, parseAndGroupInputs } from 'extensions-sandbox-shared';
import { createLogger } from '../utils/logger.js';
import { partnerInitiatedRunRouter } from './partner-initiated.js';

export const manifestRouter = Router();
manifestRouter.use('/partner-initiated', partnerInitiatedRunRouter);

const log = createLogger('manifest');

const upload = multer({
  limits: { fileSize: 1 * 1024 * 1024 }, // 1MB limit
  // Keep this synchronous: with multer below 2.5.0, an asynchronous fileFilter lets
  // one aborted upload crash the process (GHSA-q7qp-rjg7-q26m).
  fileFilter: (_req, file, cb) => {
    const allowedExtensions = ['.json', '.yaml', '.yml'];
    const ext = file.originalname.toLowerCase().slice(file.originalname.lastIndexOf('.'));
    if (allowedExtensions.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type '${ext}'. Accepted: .json, .yaml, .yml`));
    }
  },
});

/**
 * POST /api/manifest/upload
 * Accepts a manifest file (JSON or YAML), validates it, and stores it in session.
 */
manifestRouter.post('/upload', upload.single('manifest'), (req, res) => {
  if (!req.file) {
    log.warn('Upload rejected: no file provided.');
    res.status(400).json({
      valid: false,
      errors: [{ path: null, message: 'No file uploaded', severity: 'error' }],
      message: 'No manifest file provided.',
    });
    return;
  }

  const fileContent = req.file.buffer.toString('utf-8');
  const ext = req.file.originalname.toLowerCase().slice(req.file.originalname.lastIndexOf('.'));
  log.info(`Validating uploaded manifest '${req.file.originalname}' (${ext}, ${fileContent.length} bytes).`);

  // Parse file content
  let parsed: unknown;
  try {
    if (ext === '.json') {
      parsed = JSON.parse(fileContent);
    } else {
      parsed = yaml.load(fileContent);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown parse error';
    log.error(`Manifest parse failed: ${message}`);
    res.status(400).json({
      valid: false,
      errors: [{ path: null, message: `Failed to parse file: ${message}`, severity: 'error' }],
      message: 'File could not be parsed as JSON or YAML.',
      rawContent: fileContent,
    });
    return;
  }

  // Ensure parsed content is a plain object (yaml.load can return scalars or arrays)
  if (parsed === null || parsed === undefined || typeof parsed !== 'object' || Array.isArray(parsed)) {
    res.status(400).json({
      valid: false,
      errors: [{ path: null, message: 'Manifest must be a YAML/JSON object.', severity: 'error' }],
      message: 'File content is not a valid manifest object.',
      rawContent: fileContent,
    });
    return;
  }

  // Validate against schema
  const result = validateManifestDocument(parsed, fileContent);

  if (!result.valid) {
    log.warn(`Manifest schema validation failed with ${result.errors.length} error(s).`);
    for (const e of result.errors) {
      log.warn(`Manifest invalid at ${e.path}${e.line !== null ? ` (line ${e.line})` : ''}: ${e.detail}`);
    }

    res.status(422).json({
      valid: false,
      errors: result.errors,
      message: `Manifest validation failed with ${result.errors.length} error(s).`,
      rawContent: fileContent,
    });
    return;
  }

  const manifest = result.manifest;
  sessionStore.setManifest(manifest, fileContent);

  // Extract capabilities
  const summary = summarizeManifest(manifest);
  log.info(
    `Manifest '${manifest.name}' v${manifest.version} is valid: ` +
    `${summary.toolCount} tool(s) across ${summary.capabilities.length} capability(ies) [${summary.capabilities.join(', ')}].`,
  );

  res.json({
    valid: true,
    manifest: summary,
    message: describeManifest(summary),
  });
});

/**
 * POST /api/manifest/validate
 * Accepts raw manifest text (JSON or YAML) in the request body and validates it.
 */
manifestRouter.post('/validate', (req, res) => {
  const { content } = req.body as { content: string };

  if (!content || typeof content !== 'string') {
    log.warn('Validate rejected: no content provided.');
    res.status(400).json({
      valid: false,
      errors: [{ path: null, message: 'No content provided.', severity: 'error' }],
      message: 'Request body must include a "content" string.',
    });
    return;
  }

  log.info(`Validating manifest content (${content.length} bytes).`);

  // Try parsing as JSON first, then YAML
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    try {
      parsed = yaml.load(content);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown parse error';
      log.error(`Manifest parse failed: ${message}`);
      res.status(400).json({
        valid: false,
        errors: [{ path: null, message: `Failed to parse: ${message}`, severity: 'error' }],
        message: 'Content could not be parsed as JSON or YAML.',
      });
      return;
    }
  }

  if (parsed === null || parsed === undefined || typeof parsed !== 'object' || Array.isArray(parsed)) {
    res.status(400).json({
      valid: false,
      errors: [{ path: null, message: 'Manifest must be a YAML/JSON object.', severity: 'error' }],
      message: 'Content is not a valid manifest object.',
    });
    return;
  }

  const result = validateManifestDocument(parsed, content);

  if (!result.valid) {
    log.warn(`Manifest schema validation failed with ${result.errors.length} error(s).`);
    for (const e of result.errors) {
      log.warn(`Manifest invalid at ${e.path}${e.line !== null ? ` (line ${e.line})` : ''}: ${e.detail}`);
    }

    res.status(422).json({
      valid: false,
      errors: result.errors,
      message: `Manifest validation failed with ${result.errors.length} error(s).`,
    });
    return;
  }

  const manifest = result.manifest;
  sessionStore.setManifest(manifest, content);

  const summary = summarizeManifest(manifest);
  log.info(
    `Manifest '${manifest.name}' v${manifest.version} is valid: ` +
    `${summary.toolCount} tool(s) across ${summary.capabilities.length} capability(ies) [${summary.capabilities.join(', ')}].`,
  );
  res.json({
    valid: true,
    manifest: summary,
    message: describeManifest(summary),
  });
});

/**
 * GET /api/manifest
 * Returns the currently loaded manifest metadata (or 404 if none).
 */
manifestRouter.get('/', (_req, res) => {
  const manifest = sessionStore.getManifest();
  if (!manifest) {
    res.status(404).json({ error: 'No manifest loaded. Upload a manifest first.' });
    return;
  }

  const capabilities = [...new Set(manifest.tools.map((t) => t.capability))];
  res.json({
    name: manifest.name,
    version: manifest.version,
    description: manifest.description,
    toolCount: manifest.tools.length,
    capabilities,
  });
});

/**
 * GET /api/manifest/capabilities
 * Returns parsed capabilities grouped by the tool `capability` field.
 */
manifestRouter.get('/capabilities', (_req, res) => {
  const manifest = sessionStore.getManifest();
  if (!manifest) {
    res.status(404).json({ error: 'No manifest loaded. Upload a manifest first.' });
    return;
  }

  const capabilities = parseCapabilities(manifest);
  log.info(
    `Parsed ${capabilities.length} capability(ies): ` +
    capabilities.map((c) => `${c.name} (${c.toolCount} tool(s))`).join(', '),
  );
  res.json(capabilities);
});

/**
 * GET /api/manifest/capabilities/:capabilityName/tools
 * Returns tools defined under a given capability.
 */
manifestRouter.get('/capabilities/:capabilityName/tools', (req, res) => {
  const manifest = sessionStore.getManifest();
  if (!manifest) {
    res.status(404).json({ error: 'No manifest loaded. Upload a manifest first.' });
    return;
  }

  const { capabilityName } = req.params;
  const tools = getToolsForCapability(manifest, capabilityName);

  if (tools === null) {
    log.warn(`Capability '${capabilityName}' not found in manifest.`);
    res.status(404).json({ error: 'Capability not found in manifest.' });
    return;
  }

  log.info(
    `Resolved ${tools.length} tool(s) for capability '${capabilityName}': ` +
    tools.map((t) => t.name).join(', '),
  );
  res.json(tools);
});

/**
 * DELETE /api/manifest
 * Reset Session: clears the session manifest, its validation results and listening run, and the
 * results the simulated Dragon Copilot endpoint has stored. Settings, such as authentication and
 * the simulated environment, are kept.
 */
manifestRouter.delete('/', (_req, res) => {
  sessionStore.clear();
  simulatedEnvironment.clearStoredResults();
  res.json({ message: 'Manifest cleared.' });
});

/**
 * GET /api/manifest/raw
 * Returns the raw manifest text (YAML/JSON) as uploaded.
 */
manifestRouter.get('/raw', (_req, res) => {
  const raw = sessionStore.getRawManifestText();
  if (!raw) {
    res.status(404).json({ error: 'No manifest loaded.' });
    return;
  }
  res.json({ content: raw });
});

/**
 * POST /api/manifest/execute
 * Executes a tool by calling the extension's `v1/process` endpoint using the
 * Dragon Copilot (radiologists) Extensibility API contract — a ProcessRequest
 * envelope in, a ProcessResponse envelope out (see radiologists-extensibility-api.yaml).
 *
 * Schema validation is performed here rather than being left to the caller:
 * inputs are validated against the schemas for their declared content-types
 * before the extension is called (a failure returns 422 and no call is made),
 * and the response payload is validated against the tool's output schema
 * before returning. Both results are included in the response body, so a
 * partner driving this endpoint directly gets the same guarantees as the UI.
 *
 * Body:
 *   - capability: string (required)
 *   - tool: string (required)
 *   - inputs: Record<string, string> (the capability inputs, keyed by input name)
 *   - customerTenantId: string (optional, defaults to a placeholder GUID)
 *   - bearerToken: string (optional, forwarded as Authorization: Bearer header)
 */
manifestRouter.post('/execute', async (req, res) => {
  const manifest = sessionStore.getManifest();
  if (!manifest) {
    res.status(404).json({ error: 'No manifest loaded.' });
    return;
  }

  const { capability, tool: toolName, inputs, customerTenantId, bearerToken } = req.body as {
    capability: string;
    tool: string;
    inputs: Record<string, string>;
    customerTenantId?: string;
    bearerToken?: string;
  };

  if (!capability || !toolName) {
    log.warn('Execute rejected: capability and tool are required.');
    res.status(400).json({ error: 'capability and tool are required.' });
    return;
  }

  const tool = manifest.tools.find(
    (t) => t.capability === capability && t.name === toolName
  );

  if (!tool) {
    log.warn(`Execute rejected: tool '${toolName}' not found in capability '${capability}'.`);
    res.status(404).json({ error: `Tool '${toolName}' not found in capability '${capability}'.` });
    return;
  }

  if (tool.toolType === 'partnerInitiated') {
    log.warn(`Execute rejected: tool '${toolName}' is partnerInitiated and cannot be executed.`);
    res.status(400).json({
      error:
        `Tool '${toolName}' is partnerInitiated: Dragon Copilot never calls it, so it cannot use the execute endpoint. ` +
        'Use Run Test to start a local listener for draft report submissions instead.',
    });
    return;
  }

  if (!tool.endpoint) {
    log.warn(`Execute rejected: tool '${toolName}' has no endpoint configured.`);
    res.status(400).json({ error: 'Tool endpoint is not configured in the manifest.' });
    return;
  }

  log.info(
    `Executing tool '${toolName}' (capability '${capability}') against endpoint ${tool.endpoint}. ` +
    `Inputs: [${Object.keys(inputs ?? {}).join(', ') || 'none'}].`,
  );

  // Clear any previously stored validation results – a new execution
  // invalidates prior results (the endpoint or manifest may have changed).
  sessionStore.clearValidationResults();

  // Parse input values from strings to objects and group dot-delimited field
  // paths (e.g. "report.reportText") into nested objects keyed by input name,
  // so they map onto the ProcessRequest's named-input properties. Parsed once
  // here so the payload that is validated is the payload that is sent.
  let parsedInputs: Record<string, unknown>;
  try {
    parsedInputs = parseAndGroupInputs(inputs ?? {});
  } catch (err: unknown) {
    if (!(err instanceof InvalidInputError)) throw err;
    log.warn(`Execute rejected: ${err.message} (400).`);
    res.status(400).json({ error: err.message });
    return;
  }

  // Validate the inputs against the schemas for their declared content-types
  // before making the call. Forwarding a payload the platform would reject
  // makes the sandbox report success on something that cannot ship, so this
  // fails closed rather than warning and continuing.
  const inputValidation = validateToolInputs(tool, parsedInputs);
  if (inputValidation.some((r) => !r.valid)) {
    const failed = inputValidation.filter((r) => !r.valid).length;
    log.warn(
      `Execute rejected: input validation failed for tool '${toolName}' — ` +
      `${failed} of ${inputValidation.length} input(s) do not match their declared schema (422).`,
    );
    res.status(422).json({
      error: 'Input validation failed. The extension was not called.',
      cause: 'One or more inputs do not match the schema for their declared content-type.',
      inputValidation,
    });
    return;
  }

  // When service-to-service authentication is enabled, acquire an Entra ID
  // access token (client credentials flow) and forward it as a Bearer token.
  // When disabled, fall back to any bearerToken supplied directly in the body
  // (preserves the prior behavior for testing unauthenticated endpoints).
  const authConfig = sessionStore.getAuthConfig();
  if ((authConfig.enabled || bearerToken) && !canSendBearerToken(tool.endpoint)) {
    log.warn(
      `Execute rejected: tool '${toolName}' endpoint is neither HTTPS nor localhost, ` +
      'so a bearer token would travel in cleartext (400).',
    );
    res.status(400).json({
      error:
        'Refusing to send a bearer token over plain HTTP. ' +
        'Use an https:// endpoint, or an http://localhost endpoint for local testing.',
      cause: 'The tool endpoint is neither HTTPS nor a localhost address.',
    });
    return;
  }

  let resolvedToken: string | undefined = bearerToken;
  let claimChecks: ReturnType<typeof buildClaimChecks> | undefined;
  if (authConfig.enabled) {
    try {
      const tokenResult = await acquireToken(authConfig);
      resolvedToken = tokenResult.accessToken;
      claimChecks = buildClaimChecks(tokenResult.claims, authConfig.tenantId, authConfig.clientId);
    } catch (err: unknown) {
      if (err instanceof AuthError) {
        res.status(401).json({
          error: `Authentication failed: ${err.message}`,
          cause: 'Entra ID token acquisition failed',
          category: err.category,
          entraCode: err.entraCode,
          troubleshooting: err.troubleshooting,
        });
        return;
      }
      // acquireToken only throws AuthError today, but handle any unexpected
      // error here so it never escapes to Express's default handler.
      const message = err instanceof Error ? err.message : 'Unknown error';
      res.status(500).json({
        error: `Authentication failed: ${message}`,
        cause: 'Entra ID token acquisition failed',
      });
      return;
    }
  }

  try {
    const result = await callExtensionAsync({
      tool,
      inputs: parsedInputs,
      customerTenantId: customerTenantId || '00000000-0000-0000-0000-000000000000',
      extensibilityApiVersion: manifest.radiologistsExtensibilityApiVersion,
      bearerToken: resolvedToken,
    });

    log.info(
      `Tool '${toolName}' responded ${result.status} ${result.statusText}. ` +
      `Recognized ProcessResponse envelope: ${result.processResponse ? 'yes' : 'no'}.`,
    );

    // Validate the returned payload against the tool's declared output schema.
    // A ProcessResponse carries named outputs under `payload`; take the first
    // one, falling back to the raw body when the envelope was not recognized.
    const payloadMap = result.processResponse?.payload;
    const responsePayload = payloadMap
      ? Object.values(payloadMap)[0] ?? {}
      : result.rawBody ?? {};
    const validation = validateToolResponse(tool, responsePayload);
    sessionStore.addValidationResult(validation);

    res.json({
      status: result.status,
      statusText: result.statusText,
      headers: result.headers,
      processResponse: result.processResponse ?? null,
      rawBody: result.rawBody ?? null,
      sentRequest: result.sentRequest,
      authenticated: authConfig.enabled,
      claimChecks: claimChecks ?? null,
      inputValidation,
      validation,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    log.error(`Tool '${toolName}' call to ${tool.endpoint} failed: ${message}`);

    // Categorize the failure to provide actionable troubleshooting hints.
    // Undici surfaces the real syscall code on `err.cause.code` rather than in
    // the message, so check that first and fall back to message matching for
    // errors that carry no cause (e.g. AbortError).
    const causeCode = (err as { cause?: { code?: string } })?.cause?.code ?? '';
    let cause: string;
    let troubleshooting: string[];

    if (causeCode === 'ECONNREFUSED' || message.includes('ECONNREFUSED')) {
      cause = 'Connection refused';
      troubleshooting = [
        'Ensure the extension service is running and listening on the configured port.',
        'Verify the endpoint URL in your manifest matches the running service address.',
        'Check firewall or network rules that may block the connection.',
      ];
    } else if (
      causeCode === 'ENOTFOUND' ||
      causeCode === 'EAI_AGAIN' ||
      message.includes('ENOTFOUND') ||
      message.includes('getaddrinfo')
    ) {
      cause = 'DNS resolution failed';
      troubleshooting = [
        'The hostname in the endpoint URL could not be resolved.',
        'Check for typos in the endpoint URL.',
        'Ensure DNS is reachable from the sandbox environment.',
      ];
    } else if (
      causeCode === 'UND_ERR_CONNECT_TIMEOUT' ||
      causeCode === 'UND_ERR_HEADERS_TIMEOUT' ||
      causeCode === 'UND_ERR_BODY_TIMEOUT' ||
      causeCode === 'ETIMEDOUT' ||
      (err instanceof Error && err.name === 'AbortError') ||
      message.includes('abort') ||
      message.includes('timeout')
    ) {
      cause = 'Request timed out';
      troubleshooting = [
        `The extension did not respond within the ${DEFAULT_EXTENSION_TIMEOUT_MS / 60_000}-minute timeout.`,
        'Verify the service is healthy and not overloaded.',
        'Consider increasing processing efficiency or timeout configuration.',
      ];
    } else if (
      causeCode.startsWith('ERR_TLS') ||
      causeCode.startsWith('CERT_') ||
      causeCode === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
      causeCode === 'SELF_SIGNED_CERT_IN_CHAIN' ||
      causeCode === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
      message.includes('CERT') ||
      message.includes('certificate') ||
      message.includes('SSL')
    ) {
      cause = 'TLS/SSL error';
      troubleshooting = [
        'The endpoint uses HTTPS but has an invalid or self-signed certificate.',
        'Use HTTP for local development or configure a trusted certificate.',
      ];
    } else {
      cause = 'Network error';
      troubleshooting = [
        'An unexpected error occurred while connecting to the tool endpoint.',
        'Check that the endpoint URL is correct and the service is reachable.',
      ];
    }

    // Build the request that was attempted so the Outputs tab can display it
    let sentRequest: unknown;
    try {
      sentRequest = buildProcessRequest(tool, parsedInputs, {
        customerTenantId: customerTenantId || '00000000-0000-0000-0000-000000000000',
        extensibilityApiVersion: manifest.radiologistsExtensibilityApiVersion,
      });
    } catch { /* best-effort */ }

    res.status(502).json({
      error: `Failed to reach tool endpoint: ${message}`,
      endpoint: tool.endpoint,
      cause,
      troubleshooting,
      sentRequest,
    });
  }
});

/**
 * Multer-specific error handling middleware.
 * Returns 400 with actionable messages for file-size and file-type errors.
 */
export function multerErrorHandler(err: Error, _req: Request, res: Response, next: NextFunction): void {
  if (err instanceof MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({
        valid: false,
        errors: [{ path: null, message: 'File too large. Maximum size is 1MB.', severity: 'error' }],
        message: 'File exceeds the maximum allowed size of 1MB.',
      });
      return;
    }
    res.status(400).json({
      valid: false,
      errors: [{ path: null, message: err.message, severity: 'error' }],
      message: `Upload error: ${err.message}`,
    });
    return;
  }
  if (err.message && err.message.startsWith('Unsupported file type')) {
    res.status(400).json({
      valid: false,
      errors: [{ path: null, message: err.message, severity: 'error' }],
      message: err.message,
    });
    return;
  }
  next(err);
}
