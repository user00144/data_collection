import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  CANONICAL_TASKS,
  FIXED_WORKER_IDS,
  PACKAGE_IDS,
  computeVerificationTable,
  deriveFixedWorkers,
  derivePackages,
  isPackageId,
  type FixedWorkerId,
  type PackageId,
} from '../shared/vlaPlan';
import type {
  ClaimErrorCode,
  PublicClaimInfo,
  PublicState,
  RegistrationSettings,
} from '../shared/types';

const sqliteModule = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');

const STATIC_PLAN = {
  tasks: CANONICAL_TASKS,
  packages: derivePackages(CANONICAL_TASKS),
  fixedWorkers: deriveFixedWorkers(CANONICAL_TASKS),
  verification: computeVerificationTable(CANONICAL_TASKS),
};

export type StoreResult =
  | { ok: true; claim?: PublicClaimInfo }
  | {
      ok: false;
      code: ClaimErrorCode;
      message: string;
      existingPackageId?: PackageId;
      claimedBy?: string;
    };

export function normalizeApplicantName(raw: string): string {
  return raw.replace(/\s+/g, '').toLowerCase();
}

function hashPin(pin: string, salt: string): string {
  return crypto.scryptSync(pin, salt, 32).toString('hex');
}

function createPinRecord(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const digest = hashPin(pin, salt);
  return `${salt}:${digest}`;
}

function verifyPinRecord(pin: string, stored: string): boolean {
  const [salt, digest] = stored.split(':');
  if (!salt || !digest) return false;
  const candidate = hashPin(pin, salt);
  const a = Buffer.from(digest, 'hex');
  const b = Buffer.from(candidate, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export class ClaimStore {
  private db: DatabaseSync;
  private version = 1;
  private listeners = new Set<(state: PublicState) => void>();

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new sqliteModule.DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
      this.db.exec('PRAGMA busy_timeout = 5000;');
    }
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS claims (
        package_id TEXT PRIMARY KEY,
        applicant_name TEXT NOT NULL,
        normalized_name TEXT NOT NULL UNIQUE,
        pin_hash TEXT NOT NULL,
        claimed_at TEXT NOT NULL,
        comment TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fixed_workers (
        worker_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL
      );
    `);

    // Backwards-compatible migration for existing SQLite files created before `comment` column
    const cols = this.db.prepare('PRAGMA table_info(claims)').all() as Array<{ name: string }>;
    if (!cols.some((col) => col.name === 'comment')) {
      this.db.exec("ALTER TABLE claims ADD COLUMN comment TEXT NOT NULL DEFAULT '';");
    }

    const insertSetting = this.db.prepare(
      'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
    );
    insertSetting.run('isOpen', 'true');
    insertSetting.run('allowSelfCancel', 'true');
    insertSetting.run('noticeMessage', '');
    insertSetting.run('opensAt', '');
    insertSetting.run('closesAt', '');

    const insertFixed = this.db.prepare(
      'INSERT OR IGNORE INTO fixed_workers (worker_id, display_name) VALUES (?, ?)'
    );
    for (const id of FIXED_WORKER_IDS) {
      insertFixed.run(id, '');
    }
  }

  private runImmediate<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private notifyListeners(): void {
    this.version += 1;
    if (this.listeners.size === 0) return;
    const snapshot = this.getPublicState();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  subscribe(listener: (state: PublicState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private readSettings(): RegistrationSettings {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as Array<{
      key: string;
      value: string;
    }>;
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const opensAtRaw = map.get('opensAt')?.trim() || '';
    const closesAtRaw = map.get('closesAt')?.trim() || '';
    return {
      isOpen: map.get('isOpen') !== 'false',
      allowSelfCancel: map.get('allowSelfCancel') !== 'false',
      noticeMessage: map.get('noticeMessage') ?? '',
      opensAt: opensAtRaw ? opensAtRaw : null,
      closesAt: closesAtRaw ? closesAtRaw : null,
    };
  }

  private readFixedWorkerNames(): Record<FixedWorkerId, string> {
    const rows = this.db
      .prepare('SELECT worker_id, display_name FROM fixed_workers')
      .all() as Array<{ worker_id: FixedWorkerId; display_name: string }>;

    const result: Record<FixedWorkerId, string> = {
      S1: '',
      S2: '',
      S3: '',
      S4: '',
    };
    for (const row of rows) {
      if ((FIXED_WORKER_IDS as readonly string[]).includes(row.worker_id)) {
        result[row.worker_id] = row.display_name;
      }
    }
    return result;
  }

  getPublicState(): PublicState {
    const settings = this.readSettings();
    const fixedWorkerNames = this.readFixedWorkerNames();
    const rows = this.db
      .prepare('SELECT package_id, applicant_name, claimed_at, comment FROM claims')
      .all() as Array<{
      package_id: PackageId;
      applicant_name: string;
      claimed_at: string;
      comment: string;
    }>;

    const claims = Object.fromEntries(
      PACKAGE_IDS.map((id) => [id, null])
    ) as Record<PackageId, PublicClaimInfo | null>;

    for (const row of rows) {
      if (isPackageId(row.package_id)) {
        claims[row.package_id] = {
          packageId: row.package_id,
          applicantName: row.applicant_name,
          claimedAt: row.claimed_at,
          comment: row.comment ?? '',
        };
      }
    }

    const claimedIds = PACKAGE_IDS.filter((id) => claims[id] !== null);
    const group1Claimed = claimedIds.filter((id) => id <= 'E').length;
    const group2Claimed = claimedIds.filter((id) => id >= 'F').length;

    return {
      version: this.version,
      serverTime: new Date().toISOString(),
      settings,
      claims,
      fixedWorkerNames,
      summary: {
        totalSeats: PACKAGE_IDS.length,
        claimedCount: claimedIds.length,
        remainingCount: PACKAGE_IDS.length - claimedIds.length,
        group1Remaining: 5 - group1Claimed,
        group2Remaining: 4 - group2Claimed,
      },
      plan: STATIC_PLAN,
    };
  }

  private performClaim(
    input: { packageId: string; applicantName: string; pin: string; comment?: string },
    bypassOpenCheck: boolean
  ): StoreResult {
    const packageId =
      typeof input.packageId === 'string' ? input.packageId.trim().toUpperCase() : '';
    const displayName =
      typeof input.applicantName === 'string'
        ? input.applicantName.trim().replace(/\s+/g, ' ')
        : '';
    const normalized = normalizeApplicantName(displayName);
    const pin = typeof input.pin === 'string' ? input.pin.trim() : '';
    const comment =
      typeof input.comment === 'string' ? input.comment.trim().slice(0, 40) : '';

    if (!isPackageId(packageId)) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: 'A~I 중에서 패키지를 선택해 주세요.',
      };
    }

    if (!displayName || normalized.length === 0 || displayName.length > 30) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: '이름을 입력해 주세요 (1~30자).',
      };
    }

    if (!/^\d{4}$/.test(pin)) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: '취소 보호용 PIN은 숫자 4자리로 입력해 주세요.',
      };
    }

    const result = this.runImmediate<StoreResult>(() => {
      const settings = this.readSettings();
      if (!bypassOpenCheck) {
        if (!settings.isOpen) {
          return {
            ok: false,
            code: 'REGISTRATION_CLOSED',
            message: '현재 신청이 닫혀 있습니다.',
          };
        }
        const nowMs = Date.now();
        if (settings.opensAt && nowMs < Date.parse(settings.opensAt)) {
          return {
            ok: false,
            code: 'REGISTRATION_CLOSED',
            message: '아직 신청 시작 시간이 되지 않았어요! 시작 시간에 맞춰 다시 눌러 주세요.',
          };
        }
        if (settings.closesAt && nowMs >= Date.parse(settings.closesAt)) {
          return {
            ok: false,
            code: 'REGISTRATION_CLOSED',
            message: '신청 마감 시간이 지났습니다!',
          };
        }
      }

      const fixedNames = this.readFixedWorkerNames();
      const fixedNormalizedSet = new Set<string>(
        FIXED_WORKER_IDS.map((id) => id.toLowerCase())
      );
      for (const fixedId of FIXED_WORKER_IDS) {
        const mapped = normalizeApplicantName(fixedNames[fixedId]);
        if (mapped) fixedNormalizedSet.add(mapped);
      }

      if (fixedNormalizedSet.has(normalized)) {
        return {
          ok: false,
          code: 'FIXED_WORKER_EXCLUDED',
          message:
            '어허, 고정 작업자(S1~S4)님은 여기 줄 서시면 안 됩니다! (175개 전용 고정석이 따로 있어요)',
        };
      }

      // 1. Check if package is already claimed
      const existingPkg = this.db
        .prepare('SELECT applicant_name FROM claims WHERE package_id = ?')
        .get(packageId) as { applicant_name: string } | undefined;

      if (existingPkg) {
        return {
          ok: false,
          code: 'PACKAGE_ALREADY_CLAIMED',
          claimedBy: existingPkg.applicant_name,
          message: `아쉽네요! ${existingPkg.applicant_name}님이 패키지 ${packageId}를 한발 먼저 가져가버렸어요.`,
        };
      }

      // 2. Check if this applicant already claimed another package
      const existingUser = this.db
        .prepare('SELECT package_id FROM claims WHERE normalized_name = ?')
        .get(normalized) as { package_id: PackageId } | undefined;

      if (existingUser) {
        return {
          ok: false,
          code: 'DUPLICATE_APPLICANT',
          existingPackageId: existingUser.package_id,
          message: `욕심은 금물! 이미 패키지 ${existingUser.package_id} 챙기셨잖아요. (바꾸려면 기존 자리부터 취소해 주세요)`,
        };
      }

      const claimedAt = new Date().toISOString();
      const pinHash = createPinRecord(pin);

      this.db
        .prepare(
          `INSERT INTO claims (package_id, applicant_name, normalized_name, pin_hash, claimed_at, comment)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(packageId, displayName, normalized, pinHash, claimedAt, comment);

      return {
        ok: true,
        claim: {
          packageId,
          applicantName: displayName,
          claimedAt,
          comment,
        },
      };
    });

    if (result.ok) {
      this.notifyListeners();
    }
    return result;
  }

  claimPackage(input: {
    packageId: string;
    applicantName: string;
    pin: string;
    comment?: string;
  }): StoreResult {
    return this.performClaim(input, false);
  }

  adminAssign(input: {
    packageId: string;
    applicantName: string;
    pin?: string;
    comment?: string;
  }): StoreResult {
    return this.performClaim(
      {
        packageId: input.packageId,
        applicantName: input.applicantName,
        pin: input.pin && /^\d{4}$/.test(input.pin) ? input.pin : '0000',
        comment: input.comment,
      },
      true
    );
  }

  cancelClaim(input: { packageId: string; pin: string }): StoreResult {
    const packageId =
      typeof input.packageId === 'string' ? input.packageId.trim().toUpperCase() : '';
    const pin = typeof input.pin === 'string' ? input.pin.trim() : '';

    if (!isPackageId(packageId)) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: '유효하지 않은 패키지 ID입니다.',
      };
    }

    if (!/^\d{4}$/.test(pin)) {
      return {
        ok: false,
        code: 'INVALID_PIN',
        message: 'PIN 숫자 4자리를 입력해 주세요.',
      };
    }

    const result = this.runImmediate<StoreResult>(() => {
      const settings = this.readSettings();
      const deadlinePassed =
        Boolean(settings.closesAt) && Date.now() >= Date.parse(settings.closesAt!);
      if (!settings.allowSelfCancel || deadlinePassed) {
        return {
          ok: false,
          code: 'SELF_CANCEL_DISABLED',
          message: '신청이 마감되었거나 배정이 잠겨 더 이상 취소할 수 없습니다.',
        };
      }

      const row = this.db
        .prepare('SELECT pin_hash FROM claims WHERE package_id = ?')
        .get(packageId) as { pin_hash: string } | undefined;

      if (!row) {
        return {
          ok: false,
          code: 'CLAIM_NOT_FOUND',
          message: `패키지 ${packageId}는 이미 비어 있는 자리입니다.`,
        };
      }

      if (!verifyPinRecord(pin, row.pin_hash)) {
        return {
          ok: false,
          code: 'INVALID_PIN',
          message: '땡! PIN 번호가 일치하지 않습니다. 혹시 남의 자리 취소 시도 중이신가요?',
        };
      }

      this.db.prepare('DELETE FROM claims WHERE package_id = ?').run(packageId);
      return { ok: true };
    });

    if (result.ok) {
      this.notifyListeners();
    }
    return result;
  }

  adminForceCancel(rawPackageId: string): StoreResult {
    const packageId = rawPackageId.trim().toUpperCase();
    if (!isPackageId(packageId)) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: '유효하지 않은 패키지 ID입니다.',
      };
    }

    const result = this.runImmediate<StoreResult>(() => {
      const info = this.db.prepare('DELETE FROM claims WHERE package_id = ?').run(packageId);
      if (info.changes === 0) {
        return {
          ok: false,
          code: 'CLAIM_NOT_FOUND',
          message: `패키지 ${packageId}는 이미 비어 있습니다.`,
        };
      }
      return { ok: true };
    });

    if (result.ok) {
      this.notifyListeners();
    }
    return result;
  }

  adminResetAll(): void {
    this.runImmediate(() => {
      this.db.exec('DELETE FROM claims;');
    });
    this.notifyListeners();
  }

  updateSettings(patch: Partial<RegistrationSettings>): RegistrationSettings {
    this.runImmediate(() => {
      const upsert = this.db.prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      );
      if (typeof patch.isOpen === 'boolean') {
        upsert.run('isOpen', patch.isOpen ? 'true' : 'false');
      }
      if (typeof patch.allowSelfCancel === 'boolean') {
        upsert.run('allowSelfCancel', patch.allowSelfCancel ? 'true' : 'false');
      }
      if (typeof patch.noticeMessage === 'string') {
        upsert.run('noticeMessage', patch.noticeMessage.trim());
      }
      if ('opensAt' in patch) {
        upsert.run('opensAt', patch.opensAt ? patch.opensAt.trim() : '');
      }
      if ('closesAt' in patch) {
        upsert.run('closesAt', patch.closesAt ? patch.closesAt.trim() : '');
      }
    });
    this.notifyListeners();
    return this.readSettings();
  }

  updateFixedWorkerNames(patch: Partial<Record<FixedWorkerId, string>>): Record<FixedWorkerId, string> {
    this.runImmediate(() => {
      const upsert = this.db.prepare(
        'INSERT INTO fixed_workers (worker_id, display_name) VALUES (?, ?) ON CONFLICT(worker_id) DO UPDATE SET display_name = excluded.display_name'
      );
      for (const id of FIXED_WORKER_IDS) {
        if (typeof patch[id] === 'string') {
          upsert.run(id, patch[id]!.trim());
        }
      }
    });
    this.notifyListeners();
    return this.readFixedWorkerNames();
  }

  close(): void {
    this.listeners.clear();
    this.db.close();
  }
}
