import { useEffect, useState } from 'react';
import type { PublicState } from '../shared/types';
import { SignupDashboard } from './SignupDashboard';

export function App() {
  const [initialState, setInitialState] = useState<PublicState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/state')
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to fetch initial state');
        return (await res.json()) as PublicState;
      })
      .then((data) => {
        if (active) setInitialState(data);
      })
      .catch(() => {
        if (active) setError('배정 현황을 불러오지 못했습니다. 서버 실행 상태를 확인해 주세요.');
      });

    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] p-6">
        <div className="max-w-sm rounded-xl border border-zinc-200 bg-white p-6 text-center">
          <p className="text-xs font-medium text-red-700">{error}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-zinc-950 px-4 py-2 text-xs font-semibold text-white"
          >
            다시 시도
          </button>
        </div>
      </div>
    );
  }

  if (!initialState) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] p-6">
        <div className="text-xs font-medium text-zinc-500">불러오는 중...</div>
      </div>
    );
  }

  return <SignupDashboard initialState={initialState} />;
}
