import { ChevronDown } from 'lucide-react';
import type { PublicState } from '../../shared/types';
import {
  FRIENDLY_ITEM_NAME,
  getTaskPositionsLabel,
  resolveWorkerDisplay,
} from '../formatters';

interface AllocationTablesProps {
  state: PublicState;
}

export function AllocationTables({ state }: AllocationTablesProps) {
  return (
    <details className="group rounded-2xl border border-zinc-200 bg-white overflow-hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 hover:bg-zinc-50 select-none">
        <span className="text-sm font-semibold text-[#191F28]">
          전체 배정 현황 보기
        </span>
        <ChevronDown className="h-4 w-4 text-zinc-400 transition-transform group-open:rotate-180" />
      </summary>

      <div className="border-t border-zinc-200 divide-y divide-zinc-200">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-xs">
            <thead className="bg-zinc-50 text-zinc-500">
              <tr>
                <th className="px-5 py-2.5 text-left font-medium whitespace-nowrap">물체</th>
                <th className="px-5 py-2.5 text-left font-medium whitespace-nowrap">위치 구성</th>
                <th className="px-5 py-2.5 text-left font-medium">담당자</th>
                <th className="px-5 py-2.5 text-right font-medium whitespace-nowrap">합계</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {state.plan.tasks.map((task) => {
                const totalEpisodes =
                  task.allocations.reduce((s, a) => s + a.perDirection, 0) *
                  task.directionCount;

                return (
                  <tr key={task.taskId}>
                    <td className="px-5 py-2.5 font-bold text-[#191F28] whitespace-nowrap">
                      {FRIENDLY_ITEM_NAME[task.itemId]}
                    </td>
                    <td className="px-5 py-2.5 font-semibold text-zinc-600 whitespace-nowrap">
                      {getTaskPositionsLabel(task.taskId)}
                    </td>
                    <td className="px-5 py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {task.allocations.map((alloc) => {
                          const info = resolveWorkerDisplay(
                            alloc.workerId,
                            state.claims,
                            state.fixedWorkerNames
                          );
                          const pillClass = info.isFixed
                            ? 'border-zinc-200 bg-zinc-100 text-zinc-600'
                            : info.isClaimed
                              ? 'border-[#191F28] bg-[#191F28] text-white'
                              : 'border-dashed border-zinc-300 bg-white text-zinc-400';

                          return (
                            <span
                              key={alloc.workerId}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs tabular-nums ${pillClass}`}
                            >
                              <span>{info.label}</span>
                              <span className="opacity-75">
                                ({alloc.perDirection}회씩)
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-5 py-2.5 text-right font-semibold text-[#191F28] tabular-nums whitespace-nowrap">
                      {totalEpisodes}회
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </details>
  );
}
