import type { PublicClaimInfo } from '../../shared/types';
import type { PackageId, PackageSpec } from '../../shared/vlaPlan';
import {
  FRIENDLY_ITEM_NAME,
  formatTimeKo,
  getDirectionChips,
  getPackageHeadline,
  getTaskPositionsLabel,
  type WindowPhase,
} from '../formatters';

interface PackageCardProps {
  pkg: PackageSpec;
  claim: PublicClaimInfo | null;
  windowPhase: WindowPhase;
  allowSelfCancel: boolean;
  isMyClaim: boolean;
  onSelectClaim: (packageId: PackageId) => void;
  onSelectCancel: (packageId: PackageId) => void;
  onPokeTaken: (packageId: PackageId, applicantName: string) => void;
}

export function PackageCard({
  pkg,
  claim,
  windowPhase,
  allowSelfCancel,
  isMyClaim,
  onSelectClaim,
  onSelectCancel,
  onPokeTaken,
}: PackageCardProps) {
  const isClaimed = claim !== null;
  const takenByOther = isClaimed && !isMyClaim;
  const isRegistrationOpen = windowPhase === 'open';
  const canSelfCancel = allowSelfCancel && windowPhase !== 'after_close';

  function handleCardClick() {
    if (takenByOther && claim) {
      onPokeTaken(pkg.id, claim.applicantName);
    }
  }

  return (
    <article
      data-testid={`package-card-${pkg.id}`}
      onClick={handleCardClick}
      className={`flex flex-col justify-between rounded-2xl border p-6 transition-all ${
        isMyClaim
          ? 'border-[#191F28] bg-white ring-1 ring-[#191F28]'
          : takenByOther
            ? 'border-zinc-200/80 bg-zinc-100/70 cursor-pointer hover:bg-zinc-100'
            : 'border-zinc-200 bg-white hover:border-zinc-400'
      }`}
    >
      <div>
        {/* Clean Minimal Title */}
        <div className="flex items-center justify-between gap-3">
          <h3
            className={`text-lg font-bold tracking-tight ${
              takenByOther
                ? 'text-zinc-400 line-through decoration-zinc-300'
                : 'text-[#191F28]'
            }`}
          >
            {getPackageHeadline(pkg)}
          </h3>

          {isMyClaim ? (
            <span className="shrink-0 rounded-lg bg-[#191F28] px-2.5 py-1 text-xs font-semibold text-white">
              내 자리
            </span>
          ) : null}
        </div>

        {/* If Claimed: Prominent Cheeky Taunt or My Victory Box */}
        {isClaimed ? (
          <div
            className={`mt-4 rounded-xl px-4 py-3 text-sm ${
              isMyClaim
                ? 'bg-[#191F28] text-white'
                : 'border border-zinc-200 bg-white text-zinc-700'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              {isMyClaim ? (
                <span className="font-medium">
                  나이스! <strong className="font-bold">{claim.applicantName}</strong>님이 먼저 찜했어요.
                </span>
              ) : (
                <span>
                  아쉽네요,{' '}
                  <strong className="font-bold text-[#191F28]">
                    {claim.applicantName}
                  </strong>
                  님이 먼저 가져가버렸어요!
                </span>
              )}
              <span className="shrink-0 whitespace-nowrap text-xs text-zinc-400 tabular-nums">
                {formatTimeKo(claim.claimedAt)}
              </span>
            </div>

            {claim.comment ? (
              <p
                className={`mt-1.5 text-xs font-medium ${
                  isMyClaim ? 'text-zinc-300' : 'text-zinc-500'
                }`}
              >
                “{claim.comment}”
              </p>
            ) : null}
          </div>
        ) : null}

        {/* Task Breakdown with L, R / L, C, R / LR, LC, RC */}
        <div className={`mt-4 space-y-2.5 ${takenByOther ? 'opacity-45' : ''}`}>
          {pkg.assignments.map((a) => {
            const chips = getDirectionChips(a.taskId, a.perDirection);
            const itemName = FRIENDLY_ITEM_NAME[a.itemId];
            const posLabel = getTaskPositionsLabel(a.taskId);

            return (
              <div
                key={a.taskId}
                className="rounded-xl border border-zinc-200/80 bg-[#F9FAFB] px-4 py-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[#191F28]">
                      {itemName}
                    </span>
                    <span className="rounded-md bg-white border border-zinc-200 px-2 py-0.5 text-xs font-semibold text-zinc-600">
                      {posLabel}
                    </span>
                  </div>
                  <span className="text-sm font-bold text-[#191F28] tabular-nums">
                    {a.episodes}회
                  </span>
                </div>

                <div className="mt-1.5 text-xs font-medium text-zinc-500 tabular-nums">
                  {chips.map((c) => c.label).join(' · ')}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer Action */}
      <div className="mt-5" onClick={(e) => e.stopPropagation()}>
        {isClaimed ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled
              className="flex-1 rounded-xl border border-zinc-200 bg-zinc-200/60 px-4 py-3 text-sm font-semibold text-zinc-400 cursor-not-allowed"
            >
              마감됨
            </button>

            {canSelfCancel ? (
              <button
                type="button"
                onClick={() => onSelectCancel(pkg.id)}
                className="shrink-0 whitespace-nowrap rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm font-semibold text-zinc-600 hover:border-zinc-400 hover:text-[#191F28] transition-colors cursor-pointer"
              >
                취소
              </button>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            disabled={!isRegistrationOpen}
            onClick={() => onSelectClaim(pkg.id)}
            className={`w-full rounded-xl px-4 py-3 text-sm font-semibold transition-colors ${
              isRegistrationOpen
                ? 'bg-[#191F28] text-white hover:bg-[#333D4B] active:bg-black cursor-pointer'
                : 'border border-zinc-200 bg-zinc-100 text-zinc-400 cursor-not-allowed'
            }`}
          >
            {windowPhase === 'open'
              ? '신청하기'
              : windowPhase === 'before_open'
                ? '오픈 대기 중'
                : '신청 마감'}
          </button>
        )}
      </div>
    </article>
  );
}
