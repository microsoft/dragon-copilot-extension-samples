import express from 'express';
import cors from 'cors';
import { healthRouter } from './routes/health.js';
import { manifestRouter, multerErrorHandler } from './routes/manifest.js';
import { validateRouter } from './routes/validate.js';
import { authRouter } from './routes/auth.js';
import { cliRouter } from './routes/cli.js';
import { createLogger } from './utils/logger.js';
import { dragonCopilotApiRouter } from './routes/dragon-copilot-api.js';
import { draftReportResultsRouter } from './routes/draft-report-ai-results.js';
import { simulatedEnvironmentRouter } from './routes/simulated-environment.js';
import { localRequestGuard } from './middleware/local-request-guard.js';
import { globalErrorHandler } from './middleware/error-handler.js';
import { jsonBodyParser } from './middleware/json-body.js';

const app = express();
const PORT = Number(process.env.PORT) || 4000;

const httpLog = createLogger('http');
const serverLog = createLogger('server');

app.use(cors({ origin: 'http://localhost:3000' }));

// Request logging middleware: logs each incoming request and its response
// status + duration so activity is visible in the console during `npm run dev`.
// We log `req.path` (not `req.originalUrl`) so query-string values — which in a
// healthcare context could carry sensitive/PHI-shaped data — never reach logs.
// Registered before every router, so submissions to the simulated Dragon Copilot
// API are logged too (path and status only; never the clinical body).
app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
  const start = Date.now();
  httpLog.info(`--> ${req.method} ${req.path}`);
  res.on('finish', () => {
    const durationMs = Date.now() - start;
    httpLog.info(`<-- ${req.method} ${req.path} ${res.statusCode} (${durationMs}ms)`);
  });
  next();
});

// Reject DNS-rebinding and cross-site requests before any router runs.
app.use(localRequestGuard);

// Mounted before the JSON parser: the simulated endpoint reads the raw body, so a malformed one is
// answered as Dragon Copilot answers it, and no body, not even an aborted upload, reaches the global
// error logger.
app.use('/api/v1', dragonCopilotApiRouter);
// Before the global parser, as their settings bodies can exceed the global 100 KB limit.
app.use('/api/draft-report-ai-results', draftReportResultsRouter);
app.use('/api/simulated-environment', simulatedEnvironmentRouter);
app.use(jsonBodyParser);

app.use('/api/health', healthRouter);
app.use('/api/manifest', manifestRouter);
app.use('/api/validate', validateRouter);
app.use('/api/auth', authRouter);
app.use('/api/cli', cliRouter);

const ROUTES = [
  '/api/health', '/api/manifest', '/api/validate', '/api/auth', '/api/cli', '/api/simulated-environment',
  '/api/v1/tenants/:customerTenantId/environments/:environmentId/draft-report-ai-results',
  '/api/draft-report-ai-results',
];

// Handle multer-specific errors with user-friendly messages
app.use('/api/manifest', multerErrorHandler);

app.use(globalErrorHandler);

app.listen(PORT, '127.0.0.1', () => {
  serverLog.info(`listening on http://localhost:${PORT}`);
  serverLog.info(`routes: ${ROUTES.join(', ')}`);
});
