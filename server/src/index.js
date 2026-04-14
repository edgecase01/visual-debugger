const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { v4: uuidv4 } = require('uuid');
const { parseAndExecute } = require('./executor');

const app = express();
const PORT = process.env.PORT || 5000;

// ── Security & middleware ──────────────────────────────────────────────────────
app.use(helmet());
app.use(cors({ origin: 'http://localhost:3000' }));
app.use(express.json({ limit: '50kb' }));

const limiter = rateLimit({ windowMs: 60_000, max: 30 });
app.use('/api/', limiter);

// ── In-memory session store ────────────────────────────────────────────────────
const sessions = new Map();

// ── Routes ─────────────────────────────────────────────────────────────────────

/**
 * POST /api/compile
 * Body: { code: string }
 * Returns: { sessionId, steps[], errors[] }
 */
app.post('/api/compile', (req, res) => {
  const { code } = req.body;
  if (!code || typeof code !== 'string') {
    return res.status(400).json({ error: 'Invalid code payload' });
  }
  if (code.length > 10_000) {
    return res.status(400).json({ error: 'Code exceeds maximum allowed length' });
  }

  try {
    const result = parseAndExecute(code);
    if (result.errors && result.errors.length > 0) {
      return res.json({ success: false, errors: result.errors });
    }

    const sessionId = uuidv4();
    sessions.set(sessionId, {
      code,
      steps: result.steps,
      currentStep: 0,
      createdAt: Date.now(),
    });

    // Auto-clean sessions older than 30 min
    setTimeout(() => sessions.delete(sessionId), 30 * 60 * 1000);

    return res.json({ success: true, sessionId, totalSteps: result.steps.length });
  } catch (err) {
    console.error('Execution error:', err);
    return res.status(500).json({ error: 'Internal execution error', details: err.message });
  }
});

/**
 * GET /api/session/:id/step/:n
 * Returns the execution state at step n
 */
app.get('/api/session/:id/step/:n', (req, res) => {
  const session = sessions.get(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found or expired' });

  const n = parseInt(req.params.n, 10);
  if (isNaN(n) || n < 0 || n >= session.steps.length) {
    return res.status(400).json({ error: 'Invalid step index' });
  }

  return res.json({ step: session.steps[n], totalSteps: session.steps.length });
});

/**
 * GET /api/session/:id/all
 * Returns all steps for the session
 */
app.get('/api/session/:id/all', (req, res) => {
  const session = sessions.get(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found or expired' });
  return res.json({ steps: session.steps, code: session.code });
});

/**
 * DELETE /api/session/:id
 */
app.delete('/api/session/:id', (req, res) => {
  sessions.delete(req.params.id);
  return res.json({ deleted: true });
});

// Health check
app.get('/health', (_, res) => res.json({ status: 'ok', sessions: sessions.size }));

app.listen(PORT, () => console.log(`Visual Debugger server running on port ${PORT}`));
