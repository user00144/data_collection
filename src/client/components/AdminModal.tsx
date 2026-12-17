import { useState } from 'react';
import { Check, Copy, Download, Trash2, X } from 'lucide-react';
import type { PublicState } from '../../shared/types';
import {
  FIXED_WORKER_IDS,
  PACKAGE_IDS,
  type FixedWorkerId,
  type PackageId,
} from '../../shared/vlaPlan';
import {
  generateCsvReport,
  generateSummaryText,
  getPackageHeadline,
  isoToLocalDatetimeInput,
  localDatetimeInputToIso,
} from '../formatters';

interface AdminModalProps {
  state: PublicState;
  fetchImpl: typeof fetch;
  onClose: () => void;
  onStateUpdated: (next: PublicState) => void;
}

export function AdminModal({
  state,
  fetchImpl,
  onClose,
  onStateUpdated,
}: AdminModalProps) {
  const [password, setPassword] = useState('');
  const [authenticatedPw, setAuthenticatedPw] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [noticeDraft, setNoticeDraft] = useState(state.settings.noticeMessage);
  const [opensAtDraft, setOpensAtDraft] = useState(() =>
    isoToLocalDatetimeInput(state.settings.opensAt)
  );
  const [closesAtDraft, setClosesAtDraft] = useState(() =>
    isoToLocalDatetimeInput(state.settings.closesAt)
  );
  const [fixedDraft, setFixedDraft] = useState<Record<FixedWorkerId, string>>(
    state.fixedWorkerNames
  );
  const [assignPkg, setAssignPkg] = useState<PackageId>('A');
  const [assignName, setAssignName] = useState('');
  const [assignPin, setAssignPin] = useState('0000');
  const [newAdminPw, setNewAdminPw] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [copied, setCopied] = useState(false);

  async function verifyAdmin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const res = await fetchImpl('/api/admin/verify', {
      method: 'POST',
      headers: { 'x-admin-password': password },
    });
    const body = await res.json();
    if (!res.ok) {
      setErrorMsg(body.message ?? '비밀번호가 올바르지 않습니다.');
      return;
    }
    setAuthenticatedPw(password);
    onStateUpdated(body.state);
  }

  async function patchSettings(patch: {
    isOpen?: boolean;
    allowSelfCancel?: boolean;
    noticeMessage?: string;
    opensAt?: string | null;
    closesAt?: string | null;
  }) {
    if (!authenticatedPw) return;
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await fetchImpl('/api/admin/settings', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': authenticatedPw,
      },
      body: JSON.stringify(patch),
    });
    const body = await res.json();
    if (res.ok) {
      onStateUpdated(body.state);
      setStatusMsg('설정이 저장되었습니다.');
    } else {
      setErrorMsg(body.message ?? '설정 업데이트 실패');
    }
  }

  async function handleSaveSchedule(e: React.FormEvent) {
    e.preventDefault();
    const opensIso = localDatetimeInputToIso(opensAtDraft);
    const closesIso = localDatetimeInputToIso(closesAtDraft);
    if (opensIso && closesIso && Date.parse(closesIso) <= Date.parse(opensIso)) {
      setErrorMsg('마감 일시는 시작 일시보다 뒤로 설정해 주세요.');
      return;
    }
    await patchSettings({
      isOpen: true,
      opensAt: opensIso,
      closesAt: closesIso,
    });
  }

  async function handleClearScheduleAndOpen() {
    setOpensAtDraft('');
    setClosesAtDraft('');
    await patchSettings({
      isOpen: true,
      opensAt: null,
      closesAt: null,
    });
  }

  async function saveFixedWorkers(e: React.FormEvent) {
    e.preventDefault();
    if (!authenticatedPw) return;
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await fetchImpl('/api/admin/fixed-workers', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': authenticatedPw,
      },
      body: JSON.stringify(fixedDraft),
    });
    const body = await res.json();
    if (res.ok) {
      onStateUpdated(body.state);
      setStatusMsg('고정 작업자 이름이 저장되었습니다.');
    } else {
      setErrorMsg(body.message ?? '저장 실패');
    }
  }

  async function handleAdminAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!authenticatedPw) return;
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await fetchImpl('/api/admin/assign', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': authenticatedPw,
      },
      body: JSON.stringify({
        packageId: assignPkg,
        applicantName: assignName,
        pin: assignPin,
      }),
    });
    const body = await res.json();
    if (body.state) onStateUpdated(body.state);
    if (res.ok) {
      setAssignName('');
      setStatusMsg('배정이 완료되었습니다.');
    } else {
      setErrorMsg(body.message ?? '배정 실패');
    }
  }

  async function handleForceCancel(packageId: PackageId) {
    if (!authenticatedPw) return;
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await fetchImpl(`/api/admin/claims/${packageId}`, {
      method: 'DELETE',
      headers: { 'x-admin-password': authenticatedPw },
    });
    const body = await res.json();
    if (body.state) onStateUpdated(body.state);
    if (res.ok) {
      setStatusMsg('배정을 취소했습니다.');
    } else {
      setErrorMsg(body.message ?? '취소 실패');
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!authenticatedPw) return;
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await fetchImpl('/api/admin/password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': authenticatedPw,
      },
      body: JSON.stringify({ newPassword: newAdminPw }),
    });
    const body = await res.json();
    if (res.ok) {
      setAuthenticatedPw(newAdminPw.trim());
      setNewAdminPw('');
      setStatusMsg('운영자 비밀번호가 변경되었습니다.');
    } else {
      setErrorMsg(body.message ?? '비밀번호 변경에 실패했습니다.');
    }
  }

  async function handleResetAll() {
    if (!authenticatedPw) return;
    const res = await fetchImpl('/api/admin/reset', {
      method: 'POST',
      headers: { 'x-admin-password': authenticatedPw },
    });
    const body = await res.json();
    if (res.ok) {
      onStateUpdated(body.state);
      setConfirmReset(false);
      setStatusMsg('전체 신청 내역이 초기화되었습니다.');
    }
  }

  async function handleCopySummary() {
    const text = generateSummaryText(state);
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleDownloadCsv() {
    const csv = generateCsvReport(state);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `VLA_배정현황_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const pkgById = new Map(state.plan.packages.map((p) => [p.id, p]));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="운영 관리 및 내보내기"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-xl border border-zinc-200">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-200 bg-white px-5 py-4">
          <h2 className="text-base font-bold text-[#191F28]">
            관리 및 결과 내보내기
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-[#191F28]"
            aria-label="닫기"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:border-zinc-400 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  복사됨
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  배정 요약 복사
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:border-zinc-400 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              CSV 다운로드
            </button>
          </div>

          {errorMsg ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          ) : null}
          {statusMsg ? (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs font-medium text-[#191F28]">
              {statusMsg}
            </div>
          ) : null}

          {!authenticatedPw ? (
            <form onSubmit={verifyAdmin} className="space-y-3 border-t border-zinc-200 pt-5">
              <div className="text-xs font-semibold text-[#191F28]">
                운영자 설정 잠금 해제
              </div>
              <p className="text-xs text-zinc-500">
                신청 오픈·마감, 고정 담당자 등록, 수동 변경은 운영자 비밀번호가 필요합니다.
              </p>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="운영자 비밀번호"
                  className="flex-1 rounded-xl border border-zinc-300 px-3.5 py-2 text-xs focus:border-[#191F28] focus:outline-none"
                  required
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#191F28] px-4 py-2 text-xs font-semibold text-white hover:bg-[#333D4B] cursor-pointer"
                >
                  확인
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5 border-t border-zinc-200 pt-5">
              {/* Schedule Start & End Date/Time */}
              <form
                onSubmit={handleSaveSchedule}
                className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/60 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#191F28]">
                    신청 시작 · 마감 일시 예약
                  </span>
                  <button
                    type="button"
                    onClick={handleClearScheduleAndOpen}
                    className="text-xs font-semibold text-zinc-500 hover:text-[#191F28] underline underline-offset-2 cursor-pointer"
                  >
                    시간 제한 해제 (지금 바로 열기)
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-600">
                        시작 일시
                      </span>
                      {opensAtDraft ? (
                        <button
                          type="button"
                          onClick={() => setOpensAtDraft('')}
                          className="text-[11px] text-zinc-400 hover:text-zinc-700 cursor-pointer"
                        >
                          비우기
                        </button>
                      ) : null}
                    </div>
                    <input
                      type="datetime-local"
                      value={opensAtDraft}
                      onChange={(e) => setOpensAtDraft(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs focus:border-[#191F28] focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-600">
                        마감 일시
                      </span>
                      {closesAtDraft ? (
                        <button
                          type="button"
                          onClick={() => setClosesAtDraft('')}
                          className="text-[11px] text-zinc-400 hover:text-zinc-700 cursor-pointer"
                        >
                          비우기
                        </button>
                      ) : null}
                    </div>
                    <input
                      type="datetime-local"
                      value={closesAtDraft}
                      onChange={(e) => setClosesAtDraft(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs focus:border-[#191F28] focus:outline-none"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-zinc-500">
                    시작 일시가 되면 버튼이 자동으로 활성화되고, 마감 일시 이후 자동으로 잠깁니다.
                  </span>
                  <button
                    type="submit"
                    className="shrink-0 rounded-xl bg-[#191F28] px-4 py-2 text-xs font-semibold text-white hover:bg-[#333D4B] cursor-pointer"
                  >
                    일정 적용
                  </button>
                </div>
              </form>

              <div className="space-y-3">
                <div className="text-xs font-semibold text-[#191F28]">
                  수동 상태 제어
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => patchSettings({ isOpen: !state.settings.isOpen })}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs cursor-pointer ${
                      state.settings.isOpen
                        ? 'border-[#191F28] bg-[#191F28] text-white'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700'
                    }`}
                  >
                    <span className="font-semibold">
                      선착순 신청: {state.settings.isOpen ? '열림' : '닫힘'}
                    </span>
                    <span className="opacity-70">전환</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      patchSettings({ allowSelfCancel: !state.settings.allowSelfCancel })
                    }
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs cursor-pointer ${
                      state.settings.allowSelfCancel
                        ? 'border-[#191F28] bg-white text-[#191F28]'
                        : 'border-zinc-200 bg-zinc-100 text-zinc-500'
                    }`}
                  >
                    <span className="font-semibold">
                      본인 취소: {state.settings.allowSelfCancel ? '허용' : '잠금'}
                    </span>
                    <span className="opacity-70">전환</span>
                  </button>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={noticeDraft}
                    onChange={(e) => setNoticeDraft(e.target.value)}
                    placeholder="상단 공지 문구 (비워두면 숨김)"
                    className="flex-1 rounded-xl border border-zinc-300 px-3.5 py-2 text-xs focus:border-[#191F28] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => patchSettings({ noticeMessage: noticeDraft })}
                    className="rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#191F28] hover:bg-zinc-50 cursor-pointer"
                  >
                    저장
                  </button>
                </div>
              </div>

              <form
                onSubmit={saveFixedWorkers}
                className="space-y-2.5 border-t border-zinc-200 pt-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#191F28]">
                    고정 담당(S1~S4) 이름 지정
                  </span>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#191F28] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#333D4B] cursor-pointer"
                  >
                    저장
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {FIXED_WORKER_IDS.map((id) => (
                    <label key={id} className="block">
                      <span className="text-xs font-semibold text-zinc-500">
                        {id}
                      </span>
                      <input
                        type="text"
                        value={fixedDraft[id]}
                        onChange={(e) =>
                          setFixedDraft((prev) => ({ ...prev, [id]: e.target.value }))
                        }
                        placeholder="이름"
                        className="mt-1 w-full rounded-xl border border-zinc-300 px-2.5 py-1.5 text-xs focus:border-[#191F28] focus:outline-none"
                      />
                    </label>
                  ))}
                </div>
              </form>

              <div className="space-y-3 border-t border-zinc-200 pt-4">
                <div className="text-xs font-semibold text-[#191F28]">
                  수동 배정 및 개별 취소
                </div>

                <form onSubmit={handleAdminAssign} className="flex flex-wrap gap-2">
                  <select
                    value={assignPkg}
                    onChange={(e) => setAssignPkg(e.target.value as PackageId)}
                    className="rounded-xl border border-zinc-300 px-2.5 py-1.5 text-xs font-semibold"
                  >
                    {PACKAGE_IDS.map((id) => {
                      const pkg = pkgById.get(id)!;
                      return (
                        <option key={id} value={id}>
                          {id} · {getPackageHeadline(pkg)}{' '}
                          {state.claims[id] ? `(${state.claims[id]!.applicantName})` : '(빈 자리)'}
                        </option>
                      );
                    })}
                  </select>
                  <input
                    type="text"
                    value={assignName}
                    onChange={(e) => setAssignName(e.target.value)}
                    placeholder="작업자 이름"
                    className="flex-1 min-w-[120px] rounded-xl border border-zinc-300 px-3 py-1.5 text-xs focus:border-[#191F28] focus:outline-none"
                    required
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={assignPin}
                    onChange={(e) => setAssignPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="PIN"
                    className="w-20 rounded-xl border border-zinc-300 px-2.5 py-1.5 text-xs tabular-nums"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-[#191F28] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#333D4B] cursor-pointer"
                  >
                    배정
                  </button>
                </form>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                  {PACKAGE_IDS.map((id) => {
                    const claim = state.claims[id];
                    return (
                      <div
                        key={id}
                        className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-xs"
                      >
                        <span className="truncate">
                          <strong className="text-[#191F28]">{id}</strong>{' '}
                          {claim ? (
                            <span className="text-zinc-900">{claim.applicantName}</span>
                          ) : (
                            <span className="text-zinc-400">비어 있음</span>
                          )}
                        </span>
                        {claim ? (
                          <button
                            type="button"
                            onClick={() => handleForceCancel(id)}
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-200 hover:text-red-600 cursor-pointer"
                            title="강제 취소"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              <form
                onSubmit={handleChangePassword}
                className="space-y-2 border-t border-zinc-200 pt-4"
              >
                <div className="text-xs font-semibold text-[#191F28]">
                  운영자 비밀번호 변경
                </div>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={newAdminPw}
                    onChange={(e) => setNewAdminPw(e.target.value)}
                    placeholder="새 비밀번호 입력 (4자 이상)"
                    minLength={4}
                    required
                    className="flex-1 rounded-xl border border-zinc-300 px-3.5 py-2 text-xs focus:border-[#191F28] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#191F28] hover:bg-zinc-50 cursor-pointer"
                  >
                    변경
                  </button>
                </div>
              </form>

              <div className="flex items-center justify-between border-t border-zinc-200 pt-4">
                <span className="text-xs text-zinc-500">
                  전체 신청 내역 비우기
                </span>
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="rounded-xl border border-zinc-300 px-3 py-1.5 text-xs font-semibold text-red-600 hover:border-red-300 hover:bg-red-50 cursor-pointer"
                  >
                    전체 초기화
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleResetAll}
                      className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                    >
                      초기화 확인
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="rounded-xl border border-zinc-300 px-2.5 py-1.5 text-xs text-zinc-600 cursor-pointer"
                    >
                      취소
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
