import crypto from 'node:crypto';
import { Hono, type Context } from 'hono';
import type { ClaimStore, StoreResult } from './store';
import type { ClaimErrorCode } from '../shared/types';

export interface ApiOptions {
  adminPassword?: string;
}

function statusForError(code: ClaimErrorCode): 400 | 401 | 403 | 404 | 409 {
  switch (code) {
    case 'INVALID_INPUT':
      return 400;
    case 'INVALID_PIN':
    case 'UNAUTHORIZED_ADMIN':
      return 401;
    case 'REGISTRATION_CLOSED':
    case 'SELF_CANCEL_DISABLED':
      return 403;
    case 'CLAIM_NOT_FOUND':
      return 404;
    case 'PACKAGE_ALREADY_CLAIMED':
    case 'DUPLICATE_APPLICANT':
    case 'FIXED_WORKER_EXCLUDED':
      return 409;
  }
}

function checkPasswordTimingSafe(provided: string | undefined, expected: string): boolean {
  if (!provided) return false;
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function createApiApp(store: ClaimStore, options: ApiOptions = {}): Hono {
  const adminPassword = options.adminPassword ?? process.env.ADMIN_PASSWORD ?? 'admin1234';
  const app = new Hono();

  app.get('/api/state', (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json(store.getPublicState());
  });

  app.get('/api/events', (c) => {
    const encoder = new TextEncoder();
    let cleanup: (() => void) | null = null;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const send = (payload: unknown) => {
          try {
            controller.enqueue(
              encoder.encode(`event: state\ndata: ${JSON.stringify(payload)}\n\n`)
            );
          } catch {
            // Stream closed
          }
        };

        send(store.getPublicState());
        const unsubscribe = store.subscribe((state) => {
          send(state);
        });

        const heartbeat = setInterval(() => {
          try {
            controller.enqueue(encoder.encode(': keepalive\n\n'));
          } catch {
            // Stream closed
          }
        }, 20_000);

        cleanup = () => {
          clearInterval(heartbeat);
          unsubscribe();
        };

        c.req.raw.signal?.addEventListener(
          'abort',
          () => {
            cleanup?.();
            cleanup = null;
            try {
              controller.close();
            } catch {
              // Already closed
            }
          },
          { once: true }
        );
      },
      cancel() {
        cleanup?.();
        cleanup = null;
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  });

  const respondResult = (c: Context, result: StoreResult, successStatus: 200 | 201) => {
    const state = store.getPublicState();
    if (result.ok) {
      return c.json({ ok: true, claim: result.claim, state }, successStatus);
    }
    return c.json(
      {
        ok: false,
        code: result.code,
        message: result.message,
        existingPackageId: result.existingPackageId,
        claimedBy: result.claimedBy,
        state,
      },
      statusForError(result.code)
    );
  };

  app.post('/api/claims', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const result = store.claimPackage({
      packageId: body.packageId ?? '',
      applicantName: body.applicantName ?? '',
      pin: body.pin ?? '',
      comment: body.comment ?? '',
    });
    return respondResult(c, result, 201);
  });

  app.post('/api/claims/:packageId/cancel', async (c) => {
    const packageId = c.req.param('packageId');
    const body = await c.req.json().catch(() => ({}));
    const result = store.cancelClaim({
      packageId,
      pin: body.pin ?? '',
    });
    return respondResult(c, result, 200);
  });

  // Admin authentication middleware
  app.use('/api/admin/*', async (c, next) => {
    const provided = c.req.header('x-admin-password');
    if (!checkPasswordTimingSafe(provided, adminPassword)) {
      return c.json(
        {
          ok: false,
          code: 'UNAUTHORIZED_ADMIN',
          message: '운영자 비밀번호가 일치하지 않습니다.',
        },
        401
      );
    }
    await next();
  });

  app.post('/api/admin/verify', (c) => {
    return c.json({ ok: true, state: store.getPublicState() });
  });

  app.patch('/api/admin/settings', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const current = store.getPublicState().settings;
    const nextOpens =
      'opensAt' in body
        ? typeof body.opensAt === 'string' && body.opensAt.trim()
          ? body.opensAt.trim()
          : null
        : current.opensAt;
    const nextCloses =
      'closesAt' in body
        ? typeof body.closesAt === 'string' && body.closesAt.trim()
          ? body.closesAt.trim()
          : null
        : current.closesAt;

    if (
      nextOpens &&
      nextCloses &&
      Date.parse(nextCloses) <= Date.parse(nextOpens)
    ) {
      return c.json(
        {
          ok: false,
          code: 'INVALID_INPUT',
          message: '마감 일시는 시작 일시보다 뒤로 설정해 주세요.',
          state: store.getPublicState(),
        },
        400
      );
    }

    store.updateSettings({
      isOpen: typeof body.isOpen === 'boolean' ? body.isOpen : undefined,
      allowSelfCancel: typeof body.allowSelfCancel === 'boolean' ? body.allowSelfCancel : undefined,
      noticeMessage: typeof body.noticeMessage === 'string' ? body.noticeMessage : undefined,
      ...('opensAt' in body ? { opensAt: nextOpens } : {}),
      ...('closesAt' in body ? { closesAt: nextCloses } : {}),
    });
    return c.json({ ok: true, state: store.getPublicState() });
  });

  app.patch('/api/admin/fixed-workers', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    store.updateFixedWorkerNames(body);
    return c.json({ ok: true, state: store.getPublicState() });
  });

  app.post('/api/admin/assign', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const result = store.adminAssign({
      packageId: body.packageId ?? '',
      applicantName: body.applicantName ?? '',
      pin: body.pin,
    });
    return respondResult(c, result, 201);
  });

  app.delete('/api/admin/claims/:packageId', (c) => {
    const packageId = c.req.param('packageId');
    const result = store.adminForceCancel(packageId);
    return respondResult(c, result, 200);
  });

  app.post('/api/admin/reset', (c) => {
    store.adminResetAll();
    return c.json({ ok: true, state: store.getPublicState() });
  });

  return app;
}
