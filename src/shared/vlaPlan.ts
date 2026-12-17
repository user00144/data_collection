export const PACKAGE_IDS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'] as const;
export type PackageId = (typeof PACKAGE_IDS)[number];

export const FIXED_WORKER_IDS = ['S1', 'S2', 'S3', 'S4'] as const;
export type FixedWorkerId = (typeof FIXED_WORKER_IDS)[number];

export type WorkerId = PackageId | FixedWorkerId;
export type ItemId = 1 | 2 | 3 | 4;
export type GroupId = 1 | 2;
export type DirectionType = 'LR' | 'LCR';

export interface TaskWorkerAllocation {
  workerId: WorkerId;
  perDirection: number;
}

export interface TaskSpec {
  taskId: string;
  itemId: ItemId;
  itemName: 'Cup' | 'Fabric' | 'Material Metal' | 'Material Wood';
  groupId: GroupId;
  directionType: DirectionType;
  directionCount: 2 | 3;
  allocations: TaskWorkerAllocation[];
}

export interface WorkerTaskAssignment {
  taskId: string;
  itemId: ItemId;
  itemName: TaskSpec['itemName'];
  directionType: DirectionType;
  directionCount: 2 | 3;
  perDirection: number;
  episodes: number;
}

export interface PackageSpec {
  id: PackageId;
  groupId: GroupId;
  groupTitle: string;
  assignments: WorkerTaskAssignment[];
  totalEpisodes: number;
  isSpecialRatio: boolean;
  duplicatePairWith: PackageId | null;
}

export interface FixedWorkerSpec {
  id: FixedWorkerId;
  assignments: WorkerTaskAssignment[];
  totalEpisodes: number;
  group1Episodes: number;
  group2Episodes: number;
  note: string;
}

export interface VerificationRow {
  workerId: WorkerId;
  isFixed: boolean;
  cup: number;
  fabric: number;
  metal: number;
  wood: number;
  total: number;
}

export interface VerificationTable {
  rows: VerificationRow[];
  totals: {
    cup: number;
    fabric: number;
    metal: number;
    wood: number;
    total: number;
    group1General: number;
    group1Fixed: number;
    group2General: number;
    group2Fixed: number;
  };
}

export const GROUPS: Record<GroupId, { id: GroupId; title: string; itemsLabel: string; seatCount: number }> = {
  1: {
    id: 1,
    title: '그룹 1',
    itemsLabel: 'Cup + Fabric',
    seatCount: 5,
  },
  2: {
    id: 2,
    title: '그룹 2',
    itemsLabel: 'Material Metal + Material Wood',
    seatCount: 4,
  },
};

/**
 * 5절. 세부 작업별 최종 배정표 (단일 진실 공급원 - Single Source of Truth)
 * 7절 원칙에 따라 패키지 목록(3절), 고정 작업자 배정(4절), 개인별 검산표(6절)를 모두 이 표에서 파생합니다.
 */
export const CANONICAL_TASKS: TaskSpec[] = [
  {
    taskId: '1-1',
    itemId: 1,
    itemName: 'Cup',
    groupId: 1,
    directionType: 'LR',
    directionCount: 2,
    allocations: [
      { workerId: 'A', perDirection: 20 },
      { workerId: 'B', perDirection: 20 },
      { workerId: 'E', perDirection: 5 },
      { workerId: 'S1', perDirection: 5 },
    ],
  },
  {
    taskId: '1-2',
    itemId: 1,
    itemName: 'Cup',
    groupId: 1,
    directionType: 'LCR',
    directionCount: 3,
    allocations: [
      { workerId: 'C', perDirection: 20 },
      { workerId: 'S1', perDirection: 15 },
      { workerId: 'S2', perDirection: 15 },
    ],
  },
  {
    taskId: '1-3',
    itemId: 1,
    itemName: 'Cup',
    groupId: 1,
    directionType: 'LCR',
    directionCount: 3,
    allocations: [
      { workerId: 'D', perDirection: 20 },
      { workerId: 'S1', perDirection: 20 },
      { workerId: 'S2', perDirection: 10 },
    ],
  },
  {
    taskId: '2-1',
    itemId: 2,
    itemName: 'Fabric',
    groupId: 1,
    directionType: 'LR',
    directionCount: 2,
    allocations: [
      { workerId: 'C', perDirection: 20 },
      { workerId: 'D', perDirection: 20 },
      { workerId: 'S2', perDirection: 10 },
    ],
  },
  {
    taskId: '2-2',
    itemId: 2,
    itemName: 'Fabric',
    groupId: 1,
    directionType: 'LCR',
    directionCount: 3,
    allocations: [
      { workerId: 'A', perDirection: 20 },
      { workerId: 'B', perDirection: 20 },
      { workerId: 'S1', perDirection: 10 },
    ],
  },
  {
    taskId: '2-3',
    itemId: 2,
    itemName: 'Fabric',
    groupId: 1,
    directionType: 'LCR',
    directionCount: 3,
    allocations: [
      { workerId: 'E', perDirection: 30 },
      { workerId: 'S1', perDirection: 10 },
      { workerId: 'S2', perDirection: 10 },
    ],
  },
  {
    taskId: '3-1',
    itemId: 3,
    itemName: 'Material Metal',
    groupId: 2,
    directionType: 'LR',
    directionCount: 2,
    allocations: [
      { workerId: 'F', perDirection: 20 },
      { workerId: 'G', perDirection: 20 },
      { workerId: 'S2', perDirection: 10 },
    ],
  },
  {
    taskId: '3-2',
    itemId: 3,
    itemName: 'Material Metal',
    groupId: 2,
    directionType: 'LCR',
    directionCount: 3,
    allocations: [
      { workerId: 'H', perDirection: 20 },
      { workerId: 'S3', perDirection: 15 },
      { workerId: 'S4', perDirection: 15 },
    ],
  },
  {
    taskId: '3-3',
    itemId: 3,
    itemName: 'Material Metal',
    groupId: 2,
    directionType: 'LCR',
    directionCount: 3,
    allocations: [
      { workerId: 'I', perDirection: 20 },
      { workerId: 'S3', perDirection: 10 },
      { workerId: 'S4', perDirection: 20 },
    ],
  },
  {
    taskId: '4-1',
    itemId: 4,
    itemName: 'Material Wood',
    groupId: 2,
    directionType: 'LR',
    directionCount: 2,
    allocations: [
      { workerId: 'H', perDirection: 20 },
      { workerId: 'I', perDirection: 20 },
      { workerId: 'S3', perDirection: 5 },
      { workerId: 'S4', perDirection: 5 },
    ],
  },
  {
    taskId: '4-2',
    itemId: 4,
    itemName: 'Material Wood',
    groupId: 2,
    directionType: 'LCR',
    directionCount: 3,
    allocations: [
      { workerId: 'F', perDirection: 20 },
      { workerId: 'S3', perDirection: 10 },
      { workerId: 'S4', perDirection: 20 },
    ],
  },
  {
    taskId: '4-3',
    itemId: 4,
    itemName: 'Material Wood',
    groupId: 2,
    directionType: 'LCR',
    directionCount: 3,
    allocations: [
      { workerId: 'G', perDirection: 20 },
      { workerId: 'S2', perDirection: 10 },
      { workerId: 'S3', perDirection: 20 },
    ],
  },
];

export function isFixedWorkerId(workerId: WorkerId): workerId is FixedWorkerId {
  return (FIXED_WORKER_IDS as readonly string[]).includes(workerId);
}

export function isPackageId(value: string): value is PackageId {
  return (PACKAGE_IDS as readonly string[]).includes(value);
}

function assignmentsSignature(assignments: WorkerTaskAssignment[]): string {
  return assignments.map((a) => `${a.taskId}:${a.perDirection}`).join('|');
}

export function derivePackages(tasks: TaskSpec[] = CANONICAL_TASKS): PackageSpec[] {
  const byPkg = new Map<PackageId, { groupId: GroupId; assignments: WorkerTaskAssignment[] }>();

  for (const id of PACKAGE_IDS) {
    byPkg.set(id, { groupId: id <= 'E' ? 1 : 2, assignments: [] });
  }

  for (const task of tasks) {
    for (const alloc of task.allocations) {
      if (!isFixedWorkerId(alloc.workerId)) {
        const entry = byPkg.get(alloc.workerId)!;
        entry.groupId = task.groupId;
        entry.assignments.push({
          taskId: task.taskId,
          itemId: task.itemId,
          itemName: task.itemName,
          directionType: task.directionType,
          directionCount: task.directionCount,
          perDirection: alloc.perDirection,
          episodes: alloc.perDirection * task.directionCount,
        });
      }
    }
  }

  const rawList = PACKAGE_IDS.map((id) => {
    const entry = byPkg.get(id)!;
    const totalEpisodes = entry.assignments.reduce((sum, a) => sum + a.episodes, 0);
    const hasStandard40And60 =
      entry.assignments.length === 2 &&
      entry.assignments.some((a) => a.directionType === 'LR' && a.episodes === 40) &&
      entry.assignments.some((a) => a.directionType === 'LCR' && a.episodes === 60);

    return {
      id,
      groupId: entry.groupId,
      groupTitle: `${GROUPS[entry.groupId].title} · ${GROUPS[entry.groupId].itemsLabel}`,
      assignments: entry.assignments,
      totalEpisodes,
      isSpecialRatio: !hasStandard40And60,
      signature: assignmentsSignature(entry.assignments),
    };
  });

  return rawList.map(({ signature, ...pkg }) => {
    const twin = rawList.find((other) => other.id !== pkg.id && other.signature === signature);
    return {
      ...pkg,
      duplicatePairWith: twin ? twin.id : null,
    };
  });
}

const FIXED_WORKER_NOTES: Record<FixedWorkerId, string> = {
  S1: '그룹 1(Cup + Fabric) 전담 고정 작업자',
  S2: '그룹 1(125개) + 그룹 2(50개) 겸임 · 그룹별로 몰아서 수집 시 환경 이동 1회로 단축 가능',
  S3: '그룹 2(Material Metal + Material Wood) 전담 고정 작업자',
  S4: '그룹 2(Material Metal + Material Wood) 전담 고정 작업자',
};

export function deriveFixedWorkers(tasks: TaskSpec[] = CANONICAL_TASKS): FixedWorkerSpec[] {
  return FIXED_WORKER_IDS.map((id) => {
    const assignments: WorkerTaskAssignment[] = [];
    let group1Episodes = 0;
    let group2Episodes = 0;

    for (const task of tasks) {
      const alloc = task.allocations.find((a) => a.workerId === id);
      if (alloc) {
        const episodes = alloc.perDirection * task.directionCount;
        assignments.push({
          taskId: task.taskId,
          itemId: task.itemId,
          itemName: task.itemName,
          directionType: task.directionType,
          directionCount: task.directionCount,
          perDirection: alloc.perDirection,
          episodes,
        });
        if (task.groupId === 1) {
          group1Episodes += episodes;
        } else {
          group2Episodes += episodes;
        }
      }
    }

    return {
      id,
      assignments,
      totalEpisodes: group1Episodes + group2Episodes,
      group1Episodes,
      group2Episodes,
      note: FIXED_WORKER_NOTES[id],
    };
  });
}

export function computeVerificationTable(tasks: TaskSpec[] = CANONICAL_TASKS): VerificationTable {
  const allWorkers: WorkerId[] = [...PACKAGE_IDS, ...FIXED_WORKER_IDS];
  const rowMap = new Map<WorkerId, VerificationRow>(
    allWorkers.map((workerId) => [
      workerId,
      {
        workerId,
        isFixed: isFixedWorkerId(workerId),
        cup: 0,
        fabric: 0,
        metal: 0,
        wood: 0,
        total: 0,
      },
    ])
  );

  let group1General = 0;
  let group1Fixed = 0;
  let group2General = 0;
  let group2Fixed = 0;

  for (const task of tasks) {
    for (const alloc of task.allocations) {
      const episodes = alloc.perDirection * task.directionCount;
      const row = rowMap.get(alloc.workerId)!;
      if (task.itemId === 1) row.cup += episodes;
      else if (task.itemId === 2) row.fabric += episodes;
      else if (task.itemId === 3) row.metal += episodes;
      else if (task.itemId === 4) row.wood += episodes;
      row.total += episodes;

      if (task.groupId === 1) {
        if (row.isFixed) group1Fixed += episodes;
        else group1General += episodes;
      } else {
        if (row.isFixed) group2Fixed += episodes;
        else group2General += episodes;
      }
    }
  }

  const rows = allWorkers.map((id) => rowMap.get(id)!);
  const cup = rows.reduce((s, r) => s + r.cup, 0);
  const fabric = rows.reduce((s, r) => s + r.fabric, 0);
  const metal = rows.reduce((s, r) => s + r.metal, 0);
  const wood = rows.reduce((s, r) => s + r.wood, 0);

  return {
    rows,
    totals: {
      cup,
      fabric,
      metal,
      wood,
      total: cup + fabric + metal + wood,
      group1General,
      group1Fixed,
      group2General,
      group2Fixed,
    },
  };
}

export function validateAllocationPlan(tasks: TaskSpec[]): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (tasks.length !== 12) {
    errors.push(`세부 작업 수가 12개가 아닙니다 (현재 ${tasks.length}개).`);
  }

  for (const task of tasks) {
    const sumPerDir = task.allocations.reduce((s, a) => s + a.perDirection, 0);
    if (sumPerDir !== 50) {
      errors.push(`작업 ${task.taskId}: 방향당 수량 합계가 50이 아닙니다 (현재 ${sumPerDir}).`);
    }
    const count = task.allocations.length;
    if (count < 3 || count > 4) {
      errors.push(`작업 ${task.taskId}: 참여 인원 조건(3~4명)을 벗어났습니다 (현재 ${count}명).`);
    }
    for (const alloc of task.allocations) {
      if (alloc.perDirection <= 0 || alloc.perDirection % 5 !== 0) {
        errors.push(`작업 ${task.taskId} (${alloc.workerId}): 방향당 배정량(${alloc.perDirection})이 5개 단위가 아닙니다.`);
      }
    }
  }

  const packages = derivePackages(tasks);
  for (const pkg of packages) {
    if (pkg.totalEpisodes !== 100) {
      errors.push(`일반 패키지 ${pkg.id}: 합계가 100개가 아닙니다 (현재 ${pkg.totalEpisodes}개).`);
    }
    if (pkg.assignments.length !== 2) {
      errors.push(`일반 패키지 ${pkg.id}: 맡은 세부 작업 수가 2개가 아닙니다 (현재 ${pkg.assignments.length}개).`);
    }
  }

  const fixed = deriveFixedWorkers(tasks);
  for (const worker of fixed) {
    if (worker.totalEpisodes !== 175) {
      errors.push(`고정 작업자 ${worker.id}: 합계가 175개가 아닙니다 (현재 ${worker.totalEpisodes}개).`);
    }
  }

  const verification = computeVerificationTable(tasks);
  if (verification.totals.total !== 1600) {
    errors.push(`전체 에피소드 합계가 1,600개가 아닙니다 (현재 ${verification.totals.total}개).`);
  }

  return { valid: errors.length === 0, errors };
}
