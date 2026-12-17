import { afterEach, describe, expect, it } from 'vitest';
import { ClaimStore } from '../src/server/store';
import { createApiApp } from '../src/server/api';

const stores: ClaimStore[] = [];

function setupTestApp(adminPassword = 'secret-admin-pw') {
  const store = new ClaimStore(':memory:');
  stores.push(store);
  const app = createApiApp(store, { adminPassword });
  return { store, app };
}

afterEach(() => {
  while (stores.length > 0) {
    stores.pop()!.close();
  }
});

describe('HTTP API & Real-time SSE Synchronization', () => {
  it('returns initial public state with 9 open seats on GET /api/state', async () => {
    const { app } = setupTestApp();
    const res = await app.request('/api/state');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.summary).toEqual({
      totalSeats: 9,
      claimedCount: 0,
      remainingCount: 9,
      group1Remaining: 5,
      group2Remaining: 4,
    });
    expect(body.plan.packages).toHaveLength(9);
  });

  it('handles first-come-first-served POST /api/claims with 201 and blocks subsequent race with 409', async () => {
    const { app } = setupTestApp();

    const first = await app.request('/api/claims', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageId: 'E', applicantName: '김선착', pin: '1234' }),
    });
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    expect(firstBody.ok).toBe(true);
    expect(firstBody.state.claims.E.applicantName).toBe('김선착');
    expect(firstBody.state.summary.remainingCount).toBe(8);

    // Second person tries package E -> 409 Conflict + latest state returned
    const second = await app.request('/api/claims', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageId: 'E', applicantName: '박후발', pin: '5678' }),
    });
    expect(second.status).toBe(409);
    const secondBody = await second.json();
    expect(secondBody.ok).toBe(false);
    expect(secondBody.code).toBe('PACKAGE_ALREADY_CLAIMED');
    expect(secondBody.state.claims.E.applicantName).toBe('김선착');

    // First person tries another package A -> 409 DUPLICATE_APPLICANT
    const dup = await app.request('/api/claims', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageId: 'A', applicantName: '김선착', pin: '1234' }),
    });
    expect(dup.status).toBe(409);
    const dupBody = await dup.json();
    expect(dupBody.code).toBe('DUPLICATE_APPLICANT');
    expect(dupBody.existingPackageId).toBe('E');
  });

  it('verifies PIN on POST /api/claims/:packageId/cancel', async () => {
    const { app } = setupTestApp();
    await app.request('/api/claims', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageId: 'B', applicantName: '이하은', pin: '7788' }),
    });

    const badCancel = await app.request('/api/claims/B/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0000' }),
    });
    expect(badCancel.status).toBe(401);

    const goodCancel = await app.request('/api/claims/B/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '7788' }),
    });
    expect(goodCancel.status).toBe(200);
    const body = await goodCancel.json();
    expect(body.state.claims.B).toBeNull();
  });

  it('protects /api/admin/* with x-admin-password and executes admin controls', async () => {
    const { app } = setupTestApp('my-lab-admin');

    const unauth = await app.request('/api/admin/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-password': 'wrong' },
      body: JSON.stringify({ isOpen: false }),
    });
    expect(unauth.status).toBe(401);

    const closeRes = await app.request('/api/admin/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-password': 'my-lab-admin' },
      body: JSON.stringify({ isOpen: false, noticeMessage: '신청 마감 확정' }),
    });
    expect(closeRes.status).toBe(200);

    // Public claim now returns 403 REGISTRATION_CLOSED
    const blocked = await app.request('/api/claims', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageId: 'A', applicantName: '정우성', pin: '1111' }),
    });
    expect(blocked.status).toBe(403);

    // Admin assign works even while closed
    const adminAssign = await app.request('/api/admin/assign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-password': 'my-lab-admin' },
      body: JSON.stringify({ packageId: 'A', applicantName: '정우성', pin: '1111' }),
    });
    expect(adminAssign.status).toBe(201);

    // Update fixed workers
    const fixedRes = await app.request('/api/admin/fixed-workers', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-password': 'my-lab-admin' },
      body: JSON.stringify({ S1: '김고정', S2: '이고정' }),
    });
    expect(fixedRes.status).toBe(200);
    const fixedBody = await fixedRes.json();
    expect(fixedBody.state.fixedWorkerNames.S1).toBe('김고정');

    // Force delete single claim
    const delRes = await app.request('/api/admin/claims/A', {
      method: 'DELETE',
      headers: { 'x-admin-password': 'my-lab-admin' },
    });
    expect(delRes.status).toBe(200);
    expect((await delRes.json()).state.claims.A).toBeNull();
  });

  it('streams initial state and live updates over GET /api/events SSE', async () => {
    const { app } = setupTestApp();
    const controller = new AbortController();

    const sseRes = await app.request('/api/events', { signal: controller.signal });
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get('content-type')).toContain('text/event-stream');

    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();

    const firstChunk = await reader.read();
    const firstText = decoder.decode(firstChunk.value);
    expect(firstText).toContain('event: state');
    expect(firstText).toContain('"claimedCount":0');

    // Trigger a claim and verify SSE pushes updated state immediately
    await app.request('/api/claims', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageId: 'G', applicantName: '송실시간', pin: '3344' }),
    });

    const secondChunk = await reader.read();
    const secondText = decoder.decode(secondChunk.value);
    expect(secondText).toContain('event: state');
    expect(secondText).toContain('송실시간');
    expect(secondText).toContain('"claimedCount":1');

    controller.abort();
    await reader.cancel().catch(() => {});
  });
});
