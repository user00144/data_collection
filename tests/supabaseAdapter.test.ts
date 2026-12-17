import { describe, expect, it } from 'vitest';
import type { PackageId } from '../src/shared/vlaPlan';
import {
  buildPublicStateFromRows,
  createSupabaseFetchAdapter,
  type SupabaseRpcLike,
} from '../src/client/supabaseBridge';

describe('Supabase static-hosting bridge', () => {
  it('assembles PublicState accurately from claims, settings, and fixed_workers rows', () => {
    const state = buildPublicStateFromRows({
      claims: [
        {
          package_id: 'A',
          applicant_name: '김수파',
          comment: '먼저 갑니다~',
          claimed_at: '2026-12-17T11:30:00Z',
        },
        {
          package_id: 'F',
          applicant_name: '박클라우드',
          comment: '',
          claimed_at: '2026-12-17T11:31:00Z',
        },
      ],
      settings: {
        is_open: true,
        allow_self_cancel: false,
        notice_message: '공지 테스트',
      },
      fixedWorkers: [
        { worker_id: 'S1', display_name: '정고정' },
        { worker_id: 'S2', display_name: '' },
      ],
    });

    expect(state.summary).toEqual({
      totalSeats: 9,
      claimedCount: 2,
      remainingCount: 7,
      group1Remaining: 4,
      group2Remaining: 3,
    });
    expect(state.claims.A?.applicantName).toBe('김수파');
    expect(state.claims.A?.comment).toBe('먼저 갑니다~');
    expect(state.claims.B).toBeNull();
    expect(state.settings).toEqual({
      isOpen: true,
      allowSelfCancel: false,
      noticeMessage: '공지 테스트',
      opensAt: null,
      closesAt: null,
    });
    expect(state.fixedWorkerNames.S1).toBe('정고정');
  });

  it('maps POST /api/claims RPC success (201) and PACKAGE_ALREADY_CLAIMED conflict (409) with refreshed state', async () => {
    const rows: Array<{
      package_id: string;
      applicant_name: string;
      comment: string;
      claimed_at: string;
    }> = [];

    const fakeBackend: SupabaseRpcLike = {
      async fetchRows() {
        return {
          claims: [...rows],
          settings: { is_open: true, allow_self_cancel: true, notice_message: '' },
          fixedWorkers: [],
        };
      },
      async rpc(fn, args) {
        if (fn === 'vla_claim_package') {
          const pkg = String(args.p_package_id);
          const existing = rows.find((r) => r.package_id === pkg);
          if (existing) {
            return {
              ok: false,
              code: 'PACKAGE_ALREADY_CLAIMED',
              claimedBy: existing.applicant_name,
              message: `아쉽네요! ${existing.applicant_name}님이 먼저 가져가버렸어요.`,
            };
          }
          const claimedAt = '2026-12-17T11:32:00Z';
          rows.push({
            package_id: pkg,
            applicant_name: String(args.p_applicant_name),
            comment: String(args.p_comment ?? ''),
            claimed_at: claimedAt,
          });
          return {
            ok: true,
            claim: {
              packageId: pkg as PackageId,
              applicantName: String(args.p_applicant_name),
              claimedAt,
              comment: String(args.p_comment ?? ''),
            },
          };
        }
        throw new Error(`Unexpected rpc: ${fn}`);
      },
    };

    const fetchImpl = createSupabaseFetchAdapter(fakeBackend);

    const res1 = await fetchImpl('/api/claims', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'E',
        applicantName: '이선착',
        pin: '1234',
        comment: '내 자리!',
      }),
    });
    expect(res1.status).toBe(201);
    const body1 = await res1.json();
    expect(body1.ok).toBe(true);
    expect(body1.state.claims.E.applicantName).toBe('이선착');

    const res2 = await fetchImpl('/api/claims', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'E',
        applicantName: '최후발',
        pin: '5678',
      }),
    });
    expect(res2.status).toBe(409);
    const body2 = await res2.json();
    expect(body2.code).toBe('PACKAGE_ALREADY_CLAIMED');
    expect(body2.claimedBy).toBe('이선착');
    expect(body2.state.claims.E.applicantName).toBe('이선착');
  });
});
