import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { PublicState } from '../shared/types';
import type { PackageId } from '../shared/vlaPlan';
import {
  DEFAULT_TAUNT_COMMENT,
  FRIENDLY_ITEM_NAME,
  computeWindowPhase,
  getDirectionChips,
  getLiveStatusCopy,
  getPackageHeadline,
  getTaskPositionsLabel,
  pickPokeTaunt,
} from './formatters';
import { PackageCard } from './components/PackageCard';
import { AllocationTables } from './components/AllocationTables';
import { AdminModal } from './components/AdminModal';

const MY_CLAIM_STORAGE_KEY = 'vla_my_claim_v1';

const defaultFetch: typeof fetch = (input, init) => window.fetch(input, init);

interface SavedMyClaim {
  packageId: PackageId;
  applicantName: string;
}

function loadSavedMyClaim(): SavedMyClaim | null {
  try {
    const raw = window.localStorage.getItem(MY_CLAIM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedMyClaim;
    if (
      parsed &&
      typeof parsed.packageId === 'string' &&
      typeof parsed.applicantName === 'string'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveMyClaim(value: SavedMyClaim | null): void {
  try {
    if (!value) {
      window.localStorage.removeItem(MY_CLAIM_STORAGE_KEY);
    } else {
      window.localStorage.setItem(MY_CLAIM_STORAGE_KEY, JSON.stringify(value));
    }
  } catch {
    // Ignore storage errors
  }
}

export interface SignupDashboardProps {
  initialState: PublicState;
  fetchImpl?: typeof fetch;
  disableSse?: boolean;
  subscribeLive?: (
    onState: (next: PublicState) => void,
    onConnection: (connected: boolean) => void
  ) => () => void;
}

export function SignupDashboard({
  initialState,
  fetchImpl = defaultFetch,
  disableSse = false,
  subscribeLive,
}: SignupDashboardProps) {
  const [state, setState] = useState<PublicState>(initialState);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(() => {
    const parsed = Date.parse(initialState.serverTime);
    return Number.isNaN(parsed) ? 0 : parsed - Date.now();
  });
  const [nowMs, setNowMs] = useState<number>(() => {
    const parsed = Date.parse(initialState.serverTime);
    return Number.isNaN(parsed) ? Date.now() : parsed;
  });
  const [liveConnected, setLiveConnected] = useState(!disableSse);
  const [savedClaim, setSavedClaim] = useState<SavedMyClaim | null>(() =>
    loadSavedMyClaim()
  );

  // Modal states
  const [claimModalPkgId, setClaimModalPkgId] = useState<PackageId | null>(null);
  const [applicantName, setApplicantName] = useState(
    () => loadSavedMyClaim()?.applicantName ?? ''
  );
  const [pin, setPin] = useState('');
  const [comment, setComment] = useState(DEFAULT_TAUNT_COMMENT);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [cancelModalPkgId, setCancelModalPkgId] = useState<PackageId | null>(null);
  const [cancelPin, setCancelPin] = useState('');

  const [adminOpen, setAdminOpen] = useState(false);
  const [snipedNotice, setSnipedNotice] = useState<{
    claimedBy: string;
  } | null>(null);
  const pokeCounterRef = useRef(0);

  const [toast, setToast] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  function showToast(type: 'success' | 'error', text: string) {
    setToast({ type, text });
  }

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  function applyNextState(next: PublicState) {
    setState(next);
    const parsed = Date.parse(next.serverTime);
    if (!Number.isNaN(parsed)) {
      const offset = parsed - Date.now();
      setClockOffsetMs(offset);
      setNowMs(Date.now() + offset);
    }
  }

  // Tick every 250ms whenever opensAt or closesAt is set so buttons auto-enable/disable on the exact second
  useEffect(() => {
    if (!state.settings.opensAt && !state.settings.closesAt) return;
    setNowMs(Date.now() + clockOffsetMs);
    const timer = setInterval(() => {
      setNowMs(Date.now() + clockOffsetMs);
    }, 250);
    return () => clearInterval(timer);
  }, [state.settings.opensAt, state.settings.closesAt, clockOffsetMs]);

  // Real-time stream (Supabase Realtime when subscribeLive provided, else SSE fallback)
  useEffect(() => {
    if (subscribeLive) {
      return subscribeLive(applyNextState, setLiveConnected);
    }

    if (disableSse || typeof EventSource === 'undefined') return;

    const es = new EventSource('/api/events');

    const handleStateEvent = (event: MessageEvent) => {
      try {
        const next = JSON.parse(event.data) as PublicState;
        applyNextState(next);
        setLiveConnected(true);
      } catch {
        // Ignore malformed frame
      }
    };

    es.addEventListener('state', handleStateEvent);
    es.onerror = () => {
      setLiveConnected(false);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchImpl('/api/state')
          .then((r) => (r.ok ? r.json() : null))
          .then((next: PublicState | null) => {
            if (next) applyNextState(next);
          })
          .catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      es.removeEventListener('state', handleStateEvent);
      es.close();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [disableSse, fetchImpl, subscribeLive]);

  const activeMyPackageId: PackageId | null =
    savedClaim &&
    state.claims[savedClaim.packageId]?.applicantName === savedClaim.applicantName
      ? savedClaim.packageId
      : null;

  const activeMyPackageSpec = activeMyPackageId
    ? state.plan.packages.find((p) => p.id === activeMyPackageId) ?? null
    : null;

  const selectedClaimPkg = claimModalPkgId
    ? state.plan.packages.find((p) => p.id === claimModalPkgId) ?? null
    : null;

  const selectedCancelClaim = cancelModalPkgId
    ? state.claims[cancelModalPkgId]
    : null;

  function openClaimModal(packageId: PackageId) {
    setModalError(null);
    setPin('');
    setComment(DEFAULT_TAUNT_COMMENT);
    setClaimModalPkgId(packageId);
  }

  function openCancelModal(packageId: PackageId) {
    setModalError(null);
    setCancelPin('');
    setCancelModalPkgId(packageId);
  }

  function handlePokeTaken(_packageId: PackageId, ownerName: string) {
    const idx = pokeCounterRef.current++;
    showToast('error', pickPokeTaunt(ownerName, idx));
  }

  async function handleSubmitClaim(e: React.FormEvent) {
    e.preventDefault();
    if (!claimModalPkgId) return;

    setIsSubmitting(true);
    setModalError(null);
    try {
      const res = await fetchImpl('/api/claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packageId: claimModalPkgId,
          applicantName,
          pin,
          comment,
        }),
      });
      const body = await res.json();
      if (body.state) {
        applyNextState(body.state);
      }

      if (!res.ok) {
        setModalError(body.message ?? '신청 처리 중 문제가 발생했습니다.');
        if (body.code === 'PACKAGE_ALREADY_CLAIMED') {
          const winner =
            body.claimedBy ??
            body.state?.claims?.[claimModalPkgId]?.applicantName ??
            '누군가';
          setSnipedNotice({ claimedBy: winner });
          showToast('error', body.message);
          setClaimModalPkgId(null);
        }
        return;
      }

      const nextSaved: SavedMyClaim = {
        packageId: claimModalPkgId,
        applicantName: body.claim?.applicantName ?? applicantName.trim(),
      };
      setSavedClaim(nextSaved);
      saveMyClaim(nextSaved);
      setSnipedNotice(null);
      setClaimModalPkgId(null);
      setPin('');
      showToast('success', `신청이 완료되었습니다! (${nextSaved.applicantName}님)`);
    } catch {
      setModalError('서버와 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSubmitCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelModalPkgId) return;

    setIsSubmitting(true);
    setModalError(null);
    try {
      const res = await fetchImpl(`/api/claims/${cancelModalPkgId}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: cancelPin }),
      });
      const body = await res.json();
      if (body.state) {
        applyNextState(body.state);
      }

      if (!res.ok) {
        setModalError(body.message ?? '취소 처리에 실패했습니다.');
        return;
      }

      if (savedClaim?.packageId === cancelModalPkgId) {
        setSavedClaim(null);
        saveMyClaim(null);
      }
      setCancelModalPkgId(null);
      setCancelPin('');
      showToast('success', '신청을 취소했습니다. 다른 빈 자리를 골라보세요!');
    } catch {
      setModalError('서버와 연결할 수 없습니다.');
    } finally {
      setIsSubmitting(false);
    }
  }

  const windowPhase = computeWindowPhase(state.settings, nowMs);
  const canSelfCancel =
    state.settings.allowSelfCancel && windowPhase !== 'after_close';

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#191F28] pb-20">
      {/* Decluttered Clean Header */}
      <header className="border-b border-zinc-200/80 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-7 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#F2F4F6] px-3.5 py-1.5 text-xs font-semibold text-[#191F28] tabular-nums">
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  liveConnected ? 'bg-emerald-500' : 'bg-zinc-400'
                }`}
              />
              <span>남은 빈 자리 {state.summary.remainingCount}개</span>
            </div>

            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              className="rounded-xl border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-600 hover:border-zinc-400 hover:text-[#191F28] transition-colors cursor-pointer"
            >
              관리
            </button>
          </div>

          <h1 className="mt-4 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#191F28]">
            로봇 데이터 수집 자리 고르기
          </h1>
          <p className="mt-2 text-sm font-medium text-zinc-600 tabular-nums">
            {getLiveStatusCopy(
              state.summary.remainingCount,
              state.summary.totalSeats,
              windowPhase,
              state.settings,
              nowMs
            )}
          </p>

          {state.settings.noticeMessage ? (
            <div className="mt-4 rounded-xl bg-[#191F28] px-4 py-3 text-sm font-medium text-white">
              {state.settings.noticeMessage}
            </div>
          ) : null}
        </div>
      </header>

      {/* Toast */}
      {toast ? (
        <div className="fixed bottom-5 right-5 z-40 max-w-sm">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#191F28] px-4 py-3.5 text-sm font-medium text-white shadow-xl">
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      <main className="mx-auto max-w-5xl px-4 pt-8 sm:px-6 space-y-8">
        {/* Dramatic Sniped Alert Banner */}
        {snipedNotice ? (
          <section className="rounded-2xl border-2 border-[#191F28] bg-white p-5 flex items-start justify-between gap-3">
            <div>
              <div className="text-base font-bold text-[#191F28]">
                간발의 차! 입력하시는 사이에 {snipedNotice.claimedBy}님이 먼저 가져가버렸어요.
              </div>
              <p className="mt-1 text-sm text-zinc-600">
                다른 자리도 마감되기 전에 아래 남은 빈 자리를 얼른 찜하세요!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSnipedNotice(null)}
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-[#191F28] cursor-pointer"
              aria-label="알림 닫기"
            >
              <X className="h-4 w-4" />
            </button>
          </section>
        ) : null}

        {/* My Claim Summary Strip */}
        {activeMyPackageSpec && savedClaim ? (
          <section className="rounded-2xl border-2 border-[#191F28] bg-white p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-[#191F28] px-2.5 py-1 text-xs font-semibold text-white">
                  내 신청 완료
                </span>
                <span className="text-base font-bold text-[#191F28]">
                  {savedClaim.applicantName}님 · {getPackageHeadline(activeMyPackageSpec)}
                </span>
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-medium text-zinc-600">
                {activeMyPackageSpec.assignments.map((a) => (
                  <span
                    key={a.taskId}
                    className="rounded-lg bg-[#F2F4F6] px-2.5 py-1"
                  >
                    <strong className="text-[#191F28]">
                      {FRIENDLY_ITEM_NAME[a.itemId]} [{getTaskPositionsLabel(a.taskId)}] {a.episodes}회
                    </strong>{' '}
                    ({getDirectionChips(a.taskId, a.perDirection)
                      .map((c) => c.label)
                      .join(' · ')})
                  </span>
                ))}
              </div>
            </div>

            {canSelfCancel ? (
              <button
                type="button"
                onClick={() => openCancelModal(activeMyPackageSpec.id)}
                className="self-start sm:self-center shrink-0 rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-700 hover:border-[#191F28] hover:text-[#191F28] cursor-pointer"
              >
                자리 바꾸기 / 취소
              </button>
            ) : null}
          </section>
        ) : null}

        {/* Unified 9-Card Grid — No Group Division */}
        <section>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {state.plan.packages.map((pkg) => (
              <PackageCard
                key={pkg.id}
                pkg={pkg}
                claim={state.claims[pkg.id]}
                windowPhase={windowPhase}
                allowSelfCancel={state.settings.allowSelfCancel}
                isMyClaim={activeMyPackageId === pkg.id}
                onSelectClaim={openClaimModal}
                onSelectCancel={openCancelModal}
                onPokeTaken={handlePokeTaken}
              />
            ))}
          </div>
        </section>

        {/* Quiet Collapsible Overview */}
        <AllocationTables state={state} />
      </main>

      {/* Claim Modal */}
      {selectedClaimPkg ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${getPackageHeadline(selectedClaimPkg)} 신청`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-extrabold text-[#191F28]">
                {getPackageHeadline(selectedClaimPkg)} 신청하기
              </h3>
              <button
                type="button"
                onClick={() => setClaimModalPkgId(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-[#191F28] cursor-pointer"
                aria-label="닫기"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Plain Korean Summary of What You Will Do */}
            <div className="mt-4 rounded-xl bg-[#F5F6F8] p-4 space-y-2.5">
              {selectedClaimPkg.assignments.map((a) => (
                <div key={a.taskId} className="text-sm">
                  <div className="flex items-center justify-between font-bold text-[#191F28]">
                    <span>
                      {FRIENDLY_ITEM_NAME[a.itemId]} ({getTaskPositionsLabel(a.taskId)})
                    </span>
                    <span className="tabular-nums">{a.episodes}회</span>
                  </div>
                  <div className="mt-0.5 text-xs font-medium text-zinc-500 tabular-nums">
                    {getDirectionChips(a.taskId, a.perDirection)
                      .map((c) => c.label)
                      .join(' · ')}
                  </div>
                </div>
              ))}
            </div>

            {modalError ? (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {modalError}
              </div>
            ) : null}

            <form onSubmit={handleSubmitClaim} className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="claim-applicant-name"
                  className="block text-xs font-semibold text-[#191F28]"
                >
                  이름
                </label>
                <input
                  id="claim-applicant-name"
                  type="text"
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  placeholder="실명 입력"
                  autoFocus
                  required
                  maxLength={30}
                  className="mt-1.5 w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm focus:border-[#191F28] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="claim-pin"
                  className="block text-xs font-semibold text-[#191F28]"
                >
                  취소할 때 사용할 4자리 PIN
                </label>
                <input
                  id="claim-pin"
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  value={pin}
                  onChange={(e) =>
                    setPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="숫자 4자리"
                  required
                  className="mt-1.5 w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm tabular-nums focus:border-[#191F28] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="claim-comment"
                  className="block text-xs font-semibold text-[#191F28]"
                >
                  늦게 온 사람들에게 남길 한마디
                </label>
                <input
                  id="claim-comment"
                  type="text"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  maxLength={40}
                  className="mt-1.5 w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm focus:border-[#191F28] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setClaimModalPkgId(null)}
                  className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-600 hover:border-zinc-400 cursor-pointer"
                >
                  닫기
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-xl bg-[#191F28] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#333D4B] disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? '선점 중...' : '신청 확정'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Self-Cancel Modal */}
      {cancelModalPkgId && selectedCancelClaim ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="신청 취소"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-extrabold text-[#191F28]">
                  신청 취소하기
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  신청자:{' '}
                  <strong className="text-[#191F28]">
                    {selectedCancelClaim.applicantName}
                  </strong>
                  님
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelModalPkgId(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-[#191F28] cursor-pointer"
                aria-label="닫기"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError ? (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {modalError}
              </div>
            ) : null}

            <form onSubmit={handleSubmitCancel} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="cancel-pin"
                  className="block text-xs font-semibold text-[#191F28]"
                >
                  신청할 때 정한 4자리 PIN
                </label>
                <input
                  id="cancel-pin"
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  value={cancelPin}
                  onChange={(e) =>
                    setCancelPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="숫자 4자리"
                  autoFocus
                  required
                  className="mt-1.5 w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm tabular-nums focus:border-[#191F28] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelModalPkgId(null)}
                  className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-600 cursor-pointer"
                >
                  돌아가기
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-xl bg-[#191F28] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#333D4B] disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? '취소 중...' : '신청 취소하기'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Operator Admin Modal */}
      {adminOpen ? (
        <AdminModal
          state={state}
          fetchImpl={fetchImpl}
          onClose={() => setAdminOpen(false)}
          onStateUpdated={applyNextState}
        />
      ) : null}
    </div>
  );
}
