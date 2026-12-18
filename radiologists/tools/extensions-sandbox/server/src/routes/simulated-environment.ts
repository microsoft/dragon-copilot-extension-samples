import { Router, json } from 'express';
import { MAX_ORDERS, settingsBodyLimit } from '../store/draft-report-results.js';
import { sessionStore } from '../store/session.js';
import { parseSimulatedEnvironmentSettings, simulatedEnvironment } from '../store/simulated-environment.js';

/**
 * Reads and changes the customer environment the simulated Dragon Copilot endpoint answers for. Mount
 * at `/api/simulated-environment`, before the global JSON parser.
 */
export const simulatedEnvironmentRouter = Router();

// The orders, the two GUIDs and the three Marketplace IDs, which the global 100 KB parser would reject.
const parseSettingsJson = json({ limit: settingsBodyLimit(MAX_ORDERS + 5), inflate: false });

function view() {
  return {
    ...simulatedEnvironment.getSettings(),
    submissionPath: simulatedEnvironment.submissionPath,
    storedResultCount: simulatedEnvironment.storedResultCount,
  };
}

simulatedEnvironmentRouter.get('/', (_req, res) => {
  res.json(view());
});

simulatedEnvironmentRouter.put('/', parseSettingsJson, (req, res) => {
  const parsed = parseSimulatedEnvironmentSettings(req.body);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  simulatedEnvironment.setSettings(parsed.settings);
  res.json(view());
});

simulatedEnvironmentRouter.delete('/stored-results', (_req, res) => {
  simulatedEnvironment.clearStoredResults();
  // Submissions are stored and recorded in the same step, so the capture's count is exact here. The
  // client skips the requests up to it, so one answered before the clear can't come back on a later poll.
  res.json({ ...view(), clearedThrough: sessionStore.partnerRuns.lastRecorded() });
});
