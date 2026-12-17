import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ClaimStore } from '../src/server/store';

const tempDirs: string[] = [];

function createTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vla-store-test-'));
  tempDirs.push(dir);
  return path.join(dir, 'test.sqlite');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('ClaimStore (SQLite first-come-first-served persistence)', () => {
  it('locks a claimed package immediately and blocks subsequent applicants from claiming the same slot', () => {
    const store = new ClaimStore(':memory:');

    const first = store.claimPackage({
      packageId: 'A',
      applicantName: '김민수',
      pin: '1234',
      comment: '먼저 갑니다~',
    });
    expect(first.ok).toBe(true);

    const second = store.claimPackage({
      packageId: 'A',
      applicantName: '이영희',
      pin: '5678',
    });
    expect(second).toEqual({
      ok: false,
      code: 'PACKAGE_ALREADY_CLAIMED',
      claimedBy: '김민수',
      message: expect.stringContaining('김민수님이'),
    });

    const state = store.getPublicState();
    expect(state.claims.A?.applicantName).toBe('김민수');
    expect(state.claims.A?.comment).toBe('먼저 갑니다~');
    // Public state must never expose PIN or PIN hash
    expect(JSON.stringify(state)).not.toContain('1234');
    store.close();
  });

  it('enforces 1-person-1-slot even with whitespace or casing variations', () => {
    const store = new ClaimStore(':memory:');

    expect(
      store.claimPackage({
        packageId: 'C',
        applicantName: '홍길동',
        pin: '1111',
      }).ok
    ).toBe(true);

    const duplicate = store.claimPackage({
      packageId: 'D',
      applicantName: ' 홍 길 동 ',
      pin: '2222',
    });

    expect(duplicate).toEqual({
      ok: false,
      code: 'DUPLICATE_APPLICANT',
      existingPackageId: 'C',
      message: expect.stringContaining('C'),
    });
    expect(store.getPublicState().claims.D).toBeNull();
    store.close();
  });

  it('excludes fixed workers (S1~S4 IDs and mapped fixed worker real names) from general package signup', () => {
    const store = new ClaimStore(':memory:');
    store.updateFixedWorkerNames({ S1: '박고정' });

    const byId = store.claimPackage({
      packageId: 'B',
      applicantName: 's1',
      pin: '1234',
    });
    expect(byId.ok).toBe(false);
    if (!byId.ok) expect(byId.code).toBe('FIXED_WORKER_EXCLUDED');

    const byMappedName = store.claimPackage({
      packageId: 'B',
      applicantName: '박 고 정',
      pin: '1234',
    });
    expect(byMappedName.ok).toBe(false);
    if (!byMappedName.ok) expect(byMappedName.code).toBe('FIXED_WORKER_EXCLUDED');

    store.close();
  });

  it('validates packageId, applicantName, and 4-digit PIN format', () => {
    const store = new ClaimStore(':memory:');

    const badPin = store.claimPackage({
      packageId: 'E',
      applicantName: '정수빈',
      pin: '12ab',
    });
    expect(badPin.ok).toBe(false);
    if (!badPin.ok) expect(badPin.code).toBe('INVALID_INPUT');

    const emptyName = store.claimPackage({
      packageId: 'E',
      applicantName: '   ',
      pin: '1234',
    });
    expect(emptyName.ok).toBe(false);
    if (!emptyName.ok) expect(emptyName.code).toBe('INVALID_INPUT');

    const badPkg = store.claimPackage({
      packageId: 'Z' as never,
      applicantName: '정수빈',
      pin: '1234',
    });
    expect(badPkg.ok).toBe(false);
    if (!badPkg.ok) expect(badPkg.code).toBe('INVALID_INPUT');

    store.close();
  });

  it('requires matching 4-digit PIN for self-cancellation and respects allowSelfCancel lock', () => {
    const store = new ClaimStore(':memory:');
    store.claimPackage({ packageId: 'F', applicantName: '최지훈', pin: '4321' });

    const wrongPin = store.cancelClaim({ packageId: 'F', pin: '0000' });
    expect(wrongPin.ok).toBe(false);
    if (!wrongPin.ok) expect(wrongPin.code).toBe('INVALID_PIN');
    expect(store.getPublicState().claims.F?.applicantName).toBe('최지훈');

    store.updateSettings({ allowSelfCancel: false });
    const lockedCancel = store.cancelClaim({ packageId: 'F', pin: '4321' });
    expect(lockedCancel.ok).toBe(false);
    if (!lockedCancel.ok) expect(lockedCancel.code).toBe('SELF_CANCEL_DISABLED');

    store.updateSettings({ allowSelfCancel: true });
    const validCancel = store.cancelClaim({ packageId: 'F', pin: '4321' });
    expect(validCancel.ok).toBe(true);
    expect(store.getPublicState().claims.F).toBeNull();

    // After canceling F, 최지훈 can claim G and someone else can claim F
    expect(store.claimPackage({ packageId: 'G', applicantName: '최지훈', pin: '4321' }).ok).toBe(true);
    expect(store.claimPackage({ packageId: 'F', applicantName: '강하늘', pin: '9876' }).ok).toBe(true);

    store.close();
  });

  it('blocks new claims when registration is closed and persists data across SQLite restarts', () => {
    const dbPath = createTempDbPath();
    const store1 = new ClaimStore(dbPath);

    expect(store1.claimPackage({ packageId: 'I', applicantName: '윤서연', pin: '2468' }).ok).toBe(true);
    store1.updateSettings({ isOpen: false, noticeMessage: '오후 8시 정각 오픈 예정' });
    store1.updateFixedWorkerNames({ S2: '한고정' });

    const whileClosed = store1.claimPackage({
      packageId: 'H',
      applicantName: '오민재',
      pin: '1357',
    });
    expect(whileClosed.ok).toBe(false);
    if (!whileClosed.ok) expect(whileClosed.code).toBe('REGISTRATION_CLOSED');
    store1.close();

    // Reopen from disk and confirm persistence + admin operations
    const store2 = new ClaimStore(dbPath);
    const state = store2.getPublicState();
    expect(state.claims.I?.applicantName).toBe('윤서연');
    expect(state.settings.isOpen).toBe(false);
    expect(state.settings.noticeMessage).toBe('오후 8시 정각 오픈 예정');
    expect(state.fixedWorkerNames.S2).toBe('한고정');

    // Admin force-assign works even when public registration is closed
    expect(store2.adminAssign({ packageId: 'H', applicantName: '오민재', pin: '1357' }).ok).toBe(true);
    expect(store2.getPublicState().claims.H?.applicantName).toBe('오민재');

    expect(store2.adminForceCancel('I').ok).toBe(true);
    expect(store2.getPublicState().claims.I).toBeNull();

    store2.adminResetAll();
    expect(store2.getPublicState().summary.claimedCount).toBe(0);
    store2.close();
  });

  it('enforces scheduled opensAt and closesAt windows for claims and self-cancellations', () => {
    const store = new ClaimStore(':memory:');
    const now = Date.now();
    const futureOpen = new Date(now + 60_000).toISOString();
    const futureClose = new Date(now + 120_000).toISOString();

    // Before opensAt -> blocked
    store.updateSettings({ isOpen: true, opensAt: futureOpen, closesAt: futureClose });
    const tooEarly = store.claimPackage({
      packageId: 'A',
      applicantName: '성급한신청자',
      pin: '1234',
    });
    expect(tooEarly.ok).toBe(false);
    if (!tooEarly.ok) expect(tooEarly.code).toBe('REGISTRATION_CLOSED');

    // Within active window (opensAt <= now < closesAt) -> allowed
    const pastOpen = new Date(now - 60_000).toISOString();
    store.updateSettings({ opensAt: pastOpen, closesAt: futureClose });
    const onTime = store.claimPackage({
      packageId: 'A',
      applicantName: '정각신청자',
      pin: '1234',
    });
    expect(onTime.ok).toBe(true);

    // After closesAt -> both new claims AND self-cancellations are blocked
    const pastClose = new Date(now - 1_000).toISOString();
    store.updateSettings({ opensAt: pastOpen, closesAt: pastClose });

    const tooLate = store.claimPackage({
      packageId: 'B',
      applicantName: '지각신청자',
      pin: '5678',
    });
    expect(tooLate.ok).toBe(false);
    if (!tooLate.ok) expect(tooLate.code).toBe('REGISTRATION_CLOSED');

    const cancelAfterDeadline = store.cancelClaim({ packageId: 'A', pin: '1234' });
    expect(cancelAfterDeadline.ok).toBe(false);
    if (!cancelAfterDeadline.ok) expect(cancelAfterDeadline.code).toBe('SELF_CANCEL_DISABLED');

    store.close();
  });
});
