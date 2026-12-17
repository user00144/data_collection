import type { PublicClaimInfo, PublicState } from '../shared/types';
import {
  FIXED_WORKER_IDS,
  PACKAGE_IDS,
  isFixedWorkerId,
  type DirectionType,
  type FixedWorkerId,
  type ItemId,
  type PackageId,
  type PackageSpec,
  type WorkerId,
} from '../shared/vlaPlan';

export const DEFAULT_TAUNT_COMMENT =
  '한발 늦으셨네요! 이 자리는 제가 먼저 가져갑니다~';

export const FRIENDLY_ITEM_NAME: Record<ItemId, string> = {
  1: 'Cup',
  2: 'Fabric',
  3: 'Metal Cube',
  4: 'Wooden Cube',
};

export function getTaskPositions(taskId: string): readonly string[] {
  if (taskId.endsWith('-1')) return ['L', 'R'];
  if (taskId.endsWith('-2')) return ['L', 'C', 'R'];
  return ['LR', 'LC', 'RC'];
}

export function getTaskPositionsLabel(taskId: string): string {
  return getTaskPositions(taskId).join(', ');
}

export function formatDirectionBreakdown(
  directionType: DirectionType,
  perDirection: number
): string {
  if (directionType === 'LR') {
    return `좌 ${perDirection} + 우 ${perDirection} = ${perDirection * 2}개`;
  }
  return `좌 ${perDirection} + 중 ${perDirection} + 우 ${perDirection} = ${perDirection * 3}개`;
}

export function getDirectionChips(
  taskId: string,
  perDirection: number
): Array<{ key: string; label: string }> {
  return getTaskPositions(taskId).map((pos) => ({
    key: pos,
    label: `${pos} ${perDirection}회`,
  }));
}

export function getTaskTitleLabel(taskId: string, itemId: ItemId): string {
  const base = FRIENDLY_ITEM_NAME[itemId];
  return taskId.endsWith('-3') ? `${base} (큐브 2개)` : base;
}

export function getPackageHeadline(pkg: PackageSpec): string {
  return pkg.assignments
    .map((a) => `${getTaskTitleLabel(a.taskId, a.itemId)} ${a.episodes}회`)
    .join(' + ');
}

export function getLiveStatusCopy(
  remainingCount: number,
  totalSeats: number,
  isOpen: boolean
): string {
  if (!isOpen) {
    return '현재 신청 대기 중입니다. 오픈되면 원하는 구성을 먼저 선택해 주세요.';
  }
  if (remainingCount === totalSeats) {
    return '원하는 구성을 하나 골라 신청해 주세요. 먼저 신청하면 바로 마감됩니다.';
  }
  if (remainingCount >= 5) {
    return '자리가 하나씩 차고 있어요. 고민하는 순간 다른 분이 먼저 가져갑니다!';
  }
  if (remainingCount >= 2) {
    return '얼마 남지 않았어요! 눈치게임 말고 지금 바로 찜하세요.';
  }
  if (remainingCount === 1) {
    return '마지막 한 자리 남았습니다! 먼저 누르는 분이 임자예요.';
  }
  return '전석 마감되었습니다! 오늘의 선착순 신청이 모두 끝났습니다.';
}

const POKE_TAUNTS = [
  (name: string) => `아쉽네요! ${name}님이 한발 먼저 채가버렸어요. 미련을 버리세요!`,
  (name: string) => `아무리 눌러도 안 열려요... ${name}님이 지금 흐뭇하게 웃고 계십니다.`,
  (name: string) => `손가락이 0.5초만 더 빨랐어도! 이 자리는 이미 ${name}님 겁니다.`,
  (name: string) => `늦었습니다! ${name}님이 이미 도장 찍고 가셨어요. 다른 빈 자리를 노려보세요!`,
];

export function pickPokeTaunt(applicantName: string, seed: number): string {
  const fn = POKE_TAUNTS[Math.abs(seed) % POKE_TAUNTS.length]!;
  return fn(applicantName);
}

export function formatTimeKo(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export interface WorkerDisplayInfo {
  workerId: WorkerId;
  name: string | null;
  isFixed: boolean;
  isClaimed: boolean;
  label: string;
}

export function resolveWorkerDisplay(
  workerId: WorkerId,
  claims: Record<PackageId, PublicClaimInfo | null>,
  fixedWorkerNames: Record<FixedWorkerId, string>
): WorkerDisplayInfo {
  if (isFixedWorkerId(workerId)) {
    const mapped = fixedWorkerNames[workerId]?.trim() || null;
    return {
      workerId,
      name: mapped,
      isFixed: true,
      isClaimed: true,
      label: mapped ? mapped : `${workerId} (고정)`,
    };
  }

  const claim = claims[workerId];
  if (claim) {
    return {
      workerId,
      name: claim.applicantName,
      isFixed: false,
      isClaimed: true,
      label: claim.applicantName,
    };
  }

  return {
    workerId,
    name: null,
    isFixed: false,
    isClaimed: false,
    label: '빈 자리',
  };
}

export function generateSummaryText(state: PublicState): string {
  const lines: string[] = [
    `[VLA 데이터 수집 배정 현황] (${state.summary.claimedCount}/${state.summary.totalSeats}석 완료)`,
    '',
    '■ 선착순 신청 (일반 9명 · 각 100회)',
  ];

  for (const pkg of state.plan.packages) {
    const claim = state.claims[pkg.id];
    const tasksSummary = pkg.assignments
      .map(
        (a) =>
          `${FRIENDLY_ITEM_NAME[a.itemId]} [${getTaskPositionsLabel(a.taskId)}] ${a.episodes}회`
      )
      .join(' + ');
    lines.push(
      `- ${pkg.id}: ${claim ? claim.applicantName : '(미신청)'} | ${tasksSummary}`
    );
  }

  lines.push('', '■ 고정 담당 (4명 · 각 175회)');
  for (const id of FIXED_WORKER_IDS) {
    const name = state.fixedWorkerNames[id]?.trim() || '(고정)';
    lines.push(`- ${id}: ${name} (175회)`);
  }

  return lines.join('\n');
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateCsvReport(state: PublicState): string {
  const header = ['ID', '유형', '작업자명', 'Cup', 'Fabric', 'Metal', 'Wood', '합계', '담당작업'];
  const lines: string[] = [header.join(',')];

  const pkgMap = new Map(state.plan.packages.map((p) => [p.id, p]));
  const fixedMap = new Map(state.plan.fixedWorkers.map((f) => [f.id, f]));

  for (const row of state.plan.verification.rows) {
    const isFixed = row.isFixed;
    const workerName = isFixed
      ? state.fixedWorkerNames[row.workerId as FixedWorkerId]?.trim() || row.workerId
      : state.claims[row.workerId as PackageId]?.applicantName ?? '(미신청)';

    const assignments = isFixed
      ? fixedMap.get(row.workerId as FixedWorkerId)?.assignments ?? []
      : pkgMap.get(row.workerId as PackageId)?.assignments ?? [];

    const detail = assignments
      .map(
        (a) =>
          `${FRIENDLY_ITEM_NAME[a.itemId]}(${getTaskPositionsLabel(a.taskId)} 각 ${a.perDirection})=${a.episodes}`
      )
      .join(' / ');

    lines.push(
      [
        row.workerId,
        isFixed ? '고정' : '일반',
        workerName,
        row.cup,
        row.fabric,
        row.metal,
        row.wood,
        row.total,
        detail,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  const t = state.plan.verification.totals;
  lines.push(['합계', '전체', `${PACKAGE_IDS.length + FIXED_WORKER_IDS.length}명`, t.cup, t.fabric, t.metal, t.wood, t.total, '12개 세부 작업'].join(','));

  return '\uFEFF' + lines.join('\n');
}
