import { useEffect, useState } from 'react';
import type { PublicState } from '../shared/types';
import { SignupDashboard } from './SignupDashboard';
import {
  createLiveSupabaseBackend,
  createSupabaseFetchAdapter,
  createSupabaseLiveSubscriber,
  getBrowserSupabaseClient,
} from './supabaseBridge';

const supabaseClient = getBrowserSupabaseClient();
const supabaseFetch = createSupabaseFetchAdapter(
  createLiveSupabaseBackend(supabaseClient)
);
const subscribeSupabase = createSupabaseLiveSubscriber(supabaseClient);

export function App() {
  const [initialState, setInitialState] = useState<PublicState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    supabaseFetch('/api/state')
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to fetch initial state');
        return (await res.json()) as PublicState;
      })
      .then((data) => {
        if (active) setInitialState(data);
      })
      .catch(() => {
        if (active) {
          setError('배정 현황을 불러오지 못했습니다. 네트워크 연결을 확인해 주세요.');
        }
      });

    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F6F8] p-6">
        <div className="max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 text-center">
          <p className="text-xs font-medium text-red-700">{error}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-xl bg-[#191F28] px-4 py-2 text-xs font-semibold text-white"
          >
            다시 시도
          </button>
        </div>
      </div>
    );
  }

  if (!initialState) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F6F8] p-6">
        <div className="text-sm font-medium text-zinc-500">불러오는 중...</div>
      </div>
    );
  }

  return (
    <SignupDashboard
      initialState={initialState}
      fetchImpl={supabaseFetch}
      subscribeLive={subscribeSupabase}
    />
  );
}
