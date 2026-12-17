import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ClaimErrorCode, PublicClaimInfo, PublicState } from '../shared/types';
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

const DEFAULT_SUPABASE_URL = 'https://rlcrosaqrgyxugtgptdg.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable_I69WX8MSgKaBW741FnetIw_xVEvPNji';

const STATIC_PLAN = {
  tasks: CANONICAL_TASKS,
  packages: derivePackages(CANONICAL_TASKS),
  fixedWorkers: deriveFixedWorkers(CANONICAL_TASKS),
  verification: computeVerificationTable(CANONICAL_TASKS),
};

export interface RawSupabaseRows {
  serverTime?: string;
  claims: Array<{
    package_id: string;
    applicant_name: string;
    comment: string;
    claimed_at: string;
  }>;
  settings: {
    is_open: boolean;
    allow_self_cancel: boolean;
    notice_message: string;
    opens_at?: string | null;
    closes_at?: string | null;
  } | null;
  fixedWorkers: Array<{
    worker_id: string;
    display_name: string;
  }>;
}

export interface RpcPayload {
  ok: boolean;
  code?: ClaimErrorCode;
  message?: string;
  existingPackageId?: PackageId;
  claimedBy?: string;
  claim?: PublicClaimInfo;
}

export interface SupabaseRpcLike {
  fetchRows(): Promise<RawSupabaseRows>;
  rpc(fn: string, args: Record<string, unknown>): Promise<RpcPayload>;
}

let versionSeq = 1;

export function buildPublicStateFromRows(rows: RawSupabaseRows): PublicState {
  const claims = Object.fromEntries(
    PACKAGE_IDS.map((id) => [id, null])
  ) as Record<PackageId, PublicClaimInfo | null>;

  for (const row of rows.claims) {
    if (isPackageId(row.package_id)) {
      claims[row.package_id] = {
        packageId: row.package_id,
        applicantName: row.applicant_name,
        claimedAt: row.claimed_at,
        comment: row.comment ?? '',
      };
    }
  }

  const fixedWorkerNames: Record<FixedWorkerId, string> = {
    S1: '',
    S2: '',
    S3: '',
    S4: '',
  };
  for (const fw of rows.fixedWorkers) {
    if ((FIXED_WORKER_IDS as readonly string[]).includes(fw.worker_id)) {
      fixedWorkerNames[fw.worker_id as FixedWorkerId] = fw.display_name ?? '';
    }
  }

  const claimedIds = PACKAGE_IDS.filter((id) => claims[id] !== null);
  const group1Claimed = claimedIds.filter((id) => id <= 'E').length;
  const group2Claimed = claimedIds.filter((id) => id >= 'F').length;

  return {
    version: versionSeq++,
    serverTime: rows.serverTime ?? new Date().toISOString(),
    settings: {
      isOpen: rows.settings?.is_open ?? true,
      allowSelfCancel: rows.settings?.allow_self_cancel ?? true,
      noticeMessage: rows.settings?.notice_message ?? '',
      opensAt: rows.settings?.opens_at ?? null,
      closesAt: rows.settings?.closes_at ?? null,
    },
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

function statusForCode(code?: ClaimErrorCode): number {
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
    default:
      return 400;
  }
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function readHeader(headers: HeadersInit | undefined, key: string): string {
  if (!headers) return '';
  if (headers instanceof Headers) return headers.get(key) ?? '';
  if (Array.isArray(headers)) {
    const found = headers.find(([k]) => k.toLowerCase() === key.toLowerCase());
    return found ? found[1] : '';
  }
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === key.toLowerCase()) return String(v ?? '');
  }
  return '';
}

function parseJsonBody(body: BodyInit | null | undefined): Record<string, unknown> {
  if (typeof body !== 'string' || !body) return {};
  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function createSupabaseFetchAdapter(backend: SupabaseRpcLike): typeof fetch {
  return async (input, init) => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.pathname
          : new URL(input.url, 'http://localhost').pathname;
    const pathname = rawUrl.startsWith('http')
      ? new URL(rawUrl).pathname
      : rawUrl.split('?')[0]!;
    const method = (init?.method ?? 'GET').toUpperCase();
    const payload = parseJsonBody(init?.body ?? null);
    const adminPw = readHeader(init?.headers, 'x-admin-password');

    const getState = async () => buildPublicStateFromRows(await backend.fetchRows());

    if (method === 'GET' && pathname === '/api/state') {
      return jsonResponse(await getState(), 200);
    }

    const handleRpc = async (
      fn: string,
      args: Record<string, unknown>,
      successStatus: number
    ) => {
      const res = await backend.rpc(fn, args);
      const state = await getState();
      if (res.ok) {
        return jsonResponse({ ok: true, claim: res.claim, state }, successStatus);
      }
      return jsonResponse(
        {
          ok: false,
          code: res.code,
          message: res.message,
          existingPackageId: res.existingPackageId,
          claimedBy: res.claimedBy,
          state,
        },
        statusForCode(res.code)
      );
    };

    if (method === 'POST' && pathname === '/api/claims') {
      return handleRpc(
        'vla_claim_package',
        {
          p_package_id: payload.packageId ?? '',
          p_applicant_name: payload.applicantName ?? '',
          p_pin: payload.pin ?? '',
          p_comment: payload.comment ?? '',
        },
        201
      );
    }

    const cancelMatch = pathname.match(/^\/api\/claims\/([^/]+)\/cancel$/);
    if (method === 'POST' && cancelMatch) {
      return handleRpc(
        'vla_cancel_claim',
        {
          p_package_id: cancelMatch[1]!,
          p_pin: payload.pin ?? '',
        },
        200
      );
    }

    if (method === 'POST' && pathname === '/api/admin/verify') {
      return handleRpc('vla_admin_verify', { p_admin_password: adminPw }, 200);
    }

    if (method === 'POST' && pathname === '/api/admin/password') {
      return handleRpc(
        'vla_admin_change_password',
        {
          p_admin_password: adminPw,
          p_new_password: typeof payload.newPassword === 'string' ? payload.newPassword : '',
        },
        200
      );
    }

    if (method === 'PATCH' && pathname === '/api/admin/settings') {
      return handleRpc(
        'vla_admin_update_settings',
        {
          p_admin_password: adminPw,
          p_payload: payload,
        },
        200
      );
    }

    if (method === 'PATCH' && pathname === '/api/admin/fixed-workers') {
      return handleRpc(
        'vla_admin_update_fixed_workers',
        {
          p_admin_password: adminPw,
          p_s1: typeof payload.S1 === 'string' ? payload.S1 : null,
          p_s2: typeof payload.S2 === 'string' ? payload.S2 : null,
          p_s3: typeof payload.S3 === 'string' ? payload.S3 : null,
          p_s4: typeof payload.S4 === 'string' ? payload.S4 : null,
        },
        200
      );
    }

    if (method === 'POST' && pathname === '/api/admin/assign') {
      return handleRpc(
        'vla_admin_assign',
        {
          p_admin_password: adminPw,
          p_package_id: payload.packageId ?? '',
          p_applicant_name: payload.applicantName ?? '',
          p_pin: typeof payload.pin === 'string' ? payload.pin : '0000',
          p_comment: typeof payload.comment === 'string' ? payload.comment : '',
        },
        201
      );
    }

    const adminDeleteMatch = pathname.match(/^\/api\/admin\/claims\/([^/]+)$/);
    if (method === 'DELETE' && adminDeleteMatch) {
      return handleRpc(
        'vla_admin_force_cancel',
        {
          p_admin_password: adminPw,
          p_package_id: adminDeleteMatch[1]!,
        },
        200
      );
    }

    if (method === 'POST' && pathname === '/api/admin/reset') {
      return handleRpc('vla_admin_reset', { p_admin_password: adminPw }, 200);
    }

    return jsonResponse({ ok: false, message: `Not found: ${pathname}` }, 404);
  };
}

export function createLiveSupabaseBackend(client: SupabaseClient): SupabaseRpcLike {
  return {
    async fetchRows() {
      const [claimsRes, settingsRes, fixedRes, timeRes] = await Promise.all([
        client
          .from('claims')
          .select('package_id, applicant_name, comment, claimed_at'),
        client
          .from('registration_settings')
          .select('is_open, allow_self_cancel, notice_message, opens_at, closes_at')
          .eq('id', 1)
          .maybeSingle(),
        client
          .from('fixed_workers')
          .select('worker_id, display_name'),
        client.rpc('vla_get_server_time'),
      ]);

      if (claimsRes.error) throw claimsRes.error;
      if (settingsRes.error) throw settingsRes.error;
      if (fixedRes.error) throw fixedRes.error;

      return {
        serverTime: typeof timeRes.data === 'string' ? timeRes.data : undefined,
        claims: claimsRes.data ?? [],
        settings: settingsRes.data,
        fixedWorkers: fixedRes.data ?? [],
      };
    },
    async rpc(fn, args) {
      const { data, error } = await client.rpc(fn, args);
      if (error) throw error;
      return data as RpcPayload;
    },
  };
}

let singletonClient: SupabaseClient | null = null;

export function getBrowserSupabaseClient(): SupabaseClient {
  if (!singletonClient) {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    const url = env?.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL;
    const key = env?.VITE_SUPABASE_PUBLISHABLE_KEY || DEFAULT_SUPABASE_PUBLISHABLE_KEY;
    singletonClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return singletonClient;
}

export function createSupabaseLiveSubscriber(client: SupabaseClient) {
  const backend = createLiveSupabaseBackend(client);

  return (
    onState: (next: PublicState) => void,
    onConnection: (connected: boolean) => void
  ): (() => void) => {
    let disposed = false;

    const refresh = () => {
      void backend
        .fetchRows()
        .then((rows) => {
          if (!disposed) onState(buildPublicStateFromRows(rows));
        })
        .catch(() => {});
    };

    const channel = client
      .channel('vla-public-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'claims' },
        refresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'registration_settings' },
        refresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'fixed_workers' },
        refresh
      )
      .subscribe((status) => {
        if (!disposed) {
          onConnection(status === 'SUBSCRIBED');
        }
      });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refresh();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      void client.removeChannel(channel);
    };
  };
}
