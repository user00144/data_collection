import { describe, expect, it } from 'vitest';
import {
  CANONICAL_TASKS,
  derivePackages,
  deriveFixedWorkers,
  computeVerificationTable,
  validateAllocationPlan,
  type TaskSpec,
} from '../src/shared/vlaPlan';

describe('VLA canonical allocation plan (derived from Section 5)', () => {
  it('derives all 9 general packages A~I with exact task items, groups, and episode counts', () => {
    const packages = derivePackages(CANONICAL_TASKS);
    expect(packages.map((p) => p.id)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']);

    const pkgA = packages.find((p) => p.id === 'A')!;
    expect(pkgA.groupId).toBe(1);
    expect(pkgA.totalEpisodes).toBe(100);
    expect(pkgA.isSpecialRatio).toBe(false);
    expect(pkgA.duplicatePairWith).toBe('B');
    expect(pkgA.assignments).toEqual([
      {
        taskId: '1-1',
        itemId: 1,
        itemName: 'Cup',
        directionType: 'LR',
        directionCount: 2,
        perDirection: 20,
        episodes: 40,
      },
      {
        taskId: '2-2',
        itemId: 2,
        itemName: 'Fabric',
        directionType: 'LCR',
        directionCount: 3,
        perDirection: 20,
        episodes: 60,
      },
    ]);

    const pkgE = packages.find((p) => p.id === 'E')!;
    expect(pkgE.groupId).toBe(1);
    expect(pkgE.totalEpisodes).toBe(100);
    expect(pkgE.isSpecialRatio).toBe(true);
    expect(pkgE.assignments.map((a) => ({ taskId: a.taskId, perDirection: a.perDirection, episodes: a.episodes }))).toEqual([
      { taskId: '1-1', perDirection: 5, episodes: 10 },
      { taskId: '2-3', perDirection: 30, episodes: 90 },
    ]);

    const pkgH = packages.find((p) => p.id === 'H')!;
    expect(pkgH.groupId).toBe(2);
    expect(pkgH.totalEpisodes).toBe(100);
    expect(pkgH.assignments.map((a) => ({ taskId: a.taskId, perDirection: a.perDirection, episodes: a.episodes }))).toEqual([
      { taskId: '3-2', perDirection: 20, episodes: 60 },
      { taskId: '4-1', perDirection: 20, episodes: 40 },
    ]);
  });

  it('derives fixed workers S1~S4 with 175 episodes each and group participation summary', () => {
    const fixed = deriveFixedWorkers(CANONICAL_TASKS);
    expect(fixed.map((w) => ({ id: w.id, totalEpisodes: w.totalEpisodes, group1Episodes: w.group1Episodes, group2Episodes: w.group2Episodes }))).toEqual([
      { id: 'S1', totalEpisodes: 175, group1Episodes: 175, group2Episodes: 0 },
      { id: 'S2', totalEpisodes: 175, group1Episodes: 125, group2Episodes: 50 },
      { id: 'S3', totalEpisodes: 175, group1Episodes: 0, group2Episodes: 175 },
      { id: 'S4', totalEpisodes: 175, group1Episodes: 0, group2Episodes: 175 },
    ]);
  });

  it('computes Section 6 personal verification table matching all 13 workers and 1,600 total episodes', () => {
    const table = computeVerificationTable(CANONICAL_TASKS);

    const byWorker = Object.fromEntries(
      table.rows.map((r) => [r.workerId, [r.cup, r.fabric, r.metal, r.wood, r.total]])
    );

    expect(byWorker).toEqual({
      A: [40, 60, 0, 0, 100],
      B: [40, 60, 0, 0, 100],
      C: [60, 40, 0, 0, 100],
      D: [60, 40, 0, 0, 100],
      E: [10, 90, 0, 0, 100],
      F: [0, 0, 40, 60, 100],
      G: [0, 0, 40, 60, 100],
      H: [0, 0, 60, 40, 100],
      I: [0, 0, 60, 40, 100],
      S1: [115, 60, 0, 0, 175],
      S2: [75, 50, 20, 30, 175],
      S3: [0, 0, 75, 100, 175],
      S4: [0, 0, 105, 70, 175],
    });

    expect(table.totals).toEqual({
      cup: 400,
      fabric: 400,
      metal: 400,
      wood: 400,
      total: 1600,
      group1General: 500,
      group1Fixed: 300,
      group2General: 400,
      group2Fixed: 400,
    });
  });

  it('validates Section 7 invariants and rejects broken task allocations', () => {
    expect(validateAllocationPlan(CANONICAL_TASKS)).toEqual({ valid: true, errors: [] });

    // Mutation 1: change 1-1 A(20) -> A(25), breaking per-direction sum == 50 and A total == 100
    const brokenPerDir: TaskSpec[] = CANONICAL_TASKS.map((t) =>
      t.taskId === '1-1'
        ? {
            ...t,
            allocations: t.allocations.map((a) =>
              a.workerId === 'A' ? { ...a, perDirection: 25 } : a
            ),
          }
        : t
    );
    const res1 = validateAllocationPlan(brokenPerDir);
    expect(res1.valid).toBe(false);
    expect(res1.errors.some((e) => e.includes('1-1'))).toBe(true);
    expect(res1.errors.some((e) => e.includes('A'))).toBe(true);

    // Mutation 2: non-5 multiple per-direction (A: 22, B: 18 in 1-1)
    const brokenUnit: TaskSpec[] = CANONICAL_TASKS.map((t) =>
      t.taskId === '1-1'
        ? {
            ...t,
            allocations: t.allocations.map((a) =>
              a.workerId === 'A'
                ? { ...a, perDirection: 22 }
                : a.workerId === 'B'
                  ? { ...a, perDirection: 18 }
                  : a
            ),
          }
        : t
    );
    const res2 = validateAllocationPlan(brokenUnit);
    expect(res2.valid).toBe(false);
    expect(res2.errors.some((e) => e.includes('5개 단위'))).toBe(true);
  });
});
