import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireAdminAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  bulkApproveSqlSubmissions,
  createFallbackSubmission,
  deleteSqlSubmissionWithAttachments,
  DuplicateMobileSqlError,
  isMobileHashLockedInSql,
  listSqlSubmissionAttachments,
  listSqlSubmissions,
  registerFirestorePhoneLockInSql,
  releaseSqlPhoneLock,
  syncFirestorePhoneLocksToSql,
  updateSqlSubmissionAdminFields,
  updateSqlSubmissionFullFields,
  ValidationSqlError,
} from './src/db/submissionsRepo.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Allow up to 8MB JSON payload for failover submissions with compressed photos
  app.use('/api', express.json({ limit: '8mb' }));
  app.use(
    '/api',
    (
      err: { status?: number; type?: string; message?: string },
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        res.status(413).json({ error: 'Payload too large' });
        return;
      }
      if (err?.status === 400) {
        res.status(400).json({ error: 'Invalid JSON request body' });
        return;
      }
      next(err);
    }
  );
  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Lightweight per-IP sliding-window rate limiter for lock mirroring (max 120 per 15 min for shared Wi-Fi)
  const lockRegisterHits = new Map<string, number[]>();
  const isLockMirrorRateLimited = (ip: string): boolean => {
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    const prev = (lockRegisterHits.get(ip) ?? []).filter((ts) => now - ts < windowMs);
    if (prev.length >= 120) {
      lockRegisterHits.set(ip, prev);
      return true;
    }
    prev.push(now);
    lockRegisterHits.set(ip, prev);
    if (lockRegisterHits.size > 2000) {
      lockRegisterHits.clear();
    }
    return false;
  };

  // Public duplicate mobile hash check (accepts only 64-char SHA-256 hex, zero PII)
  app.post('/api/submissions/check-mobile', async (req, res) => {
    try {
      const mobileHash = typeof req.body?.mobileHash === 'string' ? req.body.mobileHash : '';
      const exists = await isMobileHashLockedInSql(mobileHash);
      res.json({ exists });
    } catch (error) {
      if (error instanceof ValidationSqlError) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: 'Unable to check mobile number right now.' });
    }
  });

  // Immediately mirror a claimed Firestore phone lock hash into Cloud SQL for live duplicate detection
  app.post('/api/submissions/register-lock', async (req, res) => {
    try {
      const clientIp = String(req.ip || 'unknown');
      if (isLockMirrorRateLimited(clientIp)) {
        res.status(429).json({ error: 'Too many requests' });
        return;
      }
      const mobileHash = typeof req.body?.mobileHash === 'string' ? req.body.mobileHash : '';
      const submissionId = typeof req.body?.submissionId === 'string' ? req.body.submissionId : '';
      await registerFirestorePhoneLockInSql(mobileHash, submissionId);
      res.status(201).json({ ok: true });
    } catch (error) {
      if (error instanceof ValidationSqlError) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: 'Unable to register mobile lock right now.' });
    }
  });

  // Public automatic failover endpoint invoked seamlessly when primary Firestore reaches capacity
  app.post('/api/submissions/fallback', async (req, res) => {
    try {
      const body = req.body ?? {};
      const id = await createFallbackSubmission({
        id: typeof body.id === 'string' ? body.id : '',
        mobileHash: typeof body.mobileHash === 'string' ? body.mobileHash : '',
        formData: body.formData,
        attachments: Array.isArray(body.attachments) ? body.attachments : [],
      });
      res.status(201).json({ id, storageBackend: 'cloudsql' });
    } catch (error) {
      if (error instanceof DuplicateMobileSqlError) {
        res.status(409).json({ error: 'duplicate_mobile' });
        return;
      }
      if (error instanceof ValidationSqlError) {
        console.warn('Fallback submission rejected by validation:', error.message);
        res.status(400).json({ error: error.message });
        return;
      }
      console.error('Fallback submission unexpected error:', error);
      res.status(500).json({ error: 'Failed to store submission in backup database.' });
    }
  });

  // Admin: list Cloud SQL fallback submissions
  app.get('/api/admin/submissions', requireAdminAuth, async (req: AuthRequest, res) => {
    try {
      const rawLimit = Number(req.query['limit'] ?? 500);
      const maxRows = Number.isFinite(rawLimit) ? rawLimit : 500;
      const rows = await listSqlSubmissions(maxRows);
      res.json({ submissions: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load backup submissions.' });
    }
  });

  // Admin: fetch attachments for a Cloud SQL submission
  app.get(
    '/api/admin/submissions/:id/attachments',
    requireAdminAuth,
    async (req: AuthRequest, res) => {
      try {
        const submissionId = String(req.params['id'] ?? '');
        const attachments = await listSqlSubmissionAttachments(submissionId);
        res.json({ attachments });
      } catch (error) {
        if (error instanceof ValidationSqlError) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(500).json({ error: 'Failed to load submission attachments.' });
      }
    }
  );

  // Admin: bulk approve multiple Cloud SQL submissions in one atomic query
  app.post(
    '/api/admin/submissions/bulk-approve',
    requireAdminAuth,
    async (req: AuthRequest, res) => {
      try {
        const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
        const updatedCount = await bulkApproveSqlSubmissions(ids);
        res.json({ ok: true, updatedCount });
      } catch (error) {
        if (error instanceof ValidationSqlError) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(500).json({ error: 'Failed to bulk approve submissions.' });
      }
    }
  );

  // Admin: update status / secretariatOffice / notes or full formData on a Cloud SQL submission
  app.patch('/api/admin/submissions/:id', requireAdminAuth, async (req: AuthRequest, res) => {
    try {
      const submissionId = String(req.params['id'] ?? '');
      const body = req.body ?? {};
      if (body.formData && typeof body.formData === 'object') {
        const result = await updateSqlSubmissionFullFields(submissionId, {
          formData: body.formData,
          status: body.status,
        });
        if (!result.updated) {
          res.status(404).json({ error: 'Submission not found.' });
          return;
        }
        res.json({ ok: true, mobileHash: result.mobileHash });
        return;
      }

      const updated = await updateSqlSubmissionAdminFields(submissionId, {
        status: body.status,
        secretariatOffice: body.secretariatOffice,
        notes: body.notes,
      });
      if (!updated) {
        res.status(404).json({ error: 'Submission not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      if (error instanceof DuplicateMobileSqlError) {
        res.status(409).json({ error: 'duplicate_mobile' });
        return;
      }
      if (error instanceof ValidationSqlError) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: 'Failed to update submission.' });
    }
  });

  // Admin: delete a Cloud SQL submission, its attachments, and its phone lock
  app.delete('/api/admin/submissions/:id', requireAdminAuth, async (req: AuthRequest, res) => {
    try {
      const submissionId = String(req.params['id'] ?? '');
      const deleted = await deleteSqlSubmissionWithAttachments(submissionId);
      if (!deleted) {
        res.status(404).json({ error: 'Submission not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      if (error instanceof ValidationSqlError) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: 'Failed to delete submission.' });
    }
  });

  // Admin: idempotently mirror Firestore SHA-256 mobile hashes into Cloud SQL phone_locks
  app.post('/api/admin/phone-locks/sync', requireAdminAuth, async (req: AuthRequest, res) => {
    try {
      const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
      const syncedCount = await syncFirestorePhoneLocksToSql(entries);
      res.json({ syncedCount });
    } catch {
      res.status(500).json({ error: 'Failed to synchronize phone locks.' });
    }
  });

  // Admin: release a phone lock hash in Cloud SQL when a Firestore submission is deleted
  app.delete(
    '/api/admin/phone-locks/:mobileHash',
    requireAdminAuth,
    async (req: AuthRequest, res) => {
      try {
        const mobileHash = String(req.params['mobileHash'] ?? '');
        await releaseSqlPhoneLock(mobileHash);
        res.json({ ok: true });
      } catch (error) {
        if (error instanceof ValidationSqlError) {
          res.status(400).json({ error: error.message });
          return;
        }
        res.status(500).json({ error: 'Failed to release phone lock.' });
      }
    }
  );

  // Serve Vite dev middleware in development or built static files in production
  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    // HMR/WebSockets are disabled in this preview environment; provide a clean
    // WebSocket-free /@vite/client module so CSS injection works without WS errors.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    if (style.parentNode) style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || !queryToInject) return url;
  const [base, hash] = url.split('#');
  const sep = base.includes('?') ? '&' : '?';
  return \`\${base}\${sep}\${queryToInject}\${hash ? \`#\${hash}\` : ''}\`;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env['PORT']) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
