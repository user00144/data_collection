// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClaimStore } from '../src/server/store';
import { createApiApp } from '../src/server/api';
import {
  DEFAULT_TAUNT_COMMENT,
  formatDirectionBreakdown,
  generateCsvReport,
  generateSummaryText,
} from '../src/client/formatters';
import { SignupDashboard } from '../src/client/SignupDashboard';

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.restoreAllMocks();
  try {
    window.localStorage?.clear?.();
  } catch {
    // Node 26 without --localstorage-file
  }
});

describe('Formatter & export helpers', () => {
  it('formats LR and LCR per-direction quantities into explicit Korean breakdowns', () => {
    expect(formatDirectionBreakdown('LR', 20)).toBe('좌 20 + 우 20 = 40개');
    expect(formatDirectionBreakdown('LCR', 30)).toBe('좌 30 + 중 30 + 우 30 = 90개');
  });

  it('generates summary text and CSV reflecting claimed applicant names', () => {
    const store = new ClaimStore(':memory:');
    store.claimPackage({ packageId: 'A', applicantName: '김민수', pin: '1234' });
    store.updateFixedWorkerNames({ S1: '박고정' });
    const state = store.getPublicState();

    const text = generateSummaryText(state);
    expect(text).toContain('A: 김민수');
    expect(text).toContain('B: (미신청)');
    expect(text).toContain('S1: 박고정');

    const csv = generateCsvReport(state);
    expect(csv).toContain('A,일반,김민수,40,60,0,0,100');
    expect(csv).toContain('S1,고정,박고정,115,60,0,0,175');
    store.close();
  });
});

describe('SignupDashboard decluttered & unified-font UI', () => {
  function setupConnectedHarness() {
    const store = new ClaimStore(':memory:');
    const api = createApiApp(store, { adminPassword: 'admin1234' });

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      return api.request(url, init);
    };

    return { store, fakeFetch };
  }

  it('removes cluttered micro-copy/boxes, unifies font family, and pre-fills the default taunt comment', async () => {
    const { store, fakeFetch } = setupConnectedHarness();
    store.claimPackage({ packageId: 'A', applicantName: '선점자', pin: '1111' });

    const user = userEvent.setup();
    const { container } = render(
      <SignupDashboard
        initialState={store.getPublicState()}
        fetchImpl={fakeFetch}
        disableSse
      />
    );

    // Unified font check: zero .font-mono or <code> elements anywhere in the UI
    expect(container.querySelector('.font-mono')).toBeNull();
    expect(container.querySelector('code')).toBeNull();

    // Removed clutter checks
    expect(screen.queryAllByText(/쌍둥이 자리/)).toHaveLength(0);
    expect(screen.queryAllByText(/· 100개/)).toHaveLength(0);
    expect(screen.queryAllByText(/총 100회/)).toHaveLength(0);
    expect(screen.queryAllByText(/세팅에서만/)).toHaveLength(0);
    expect(screen.queryAllByText(/A ~ E/)).toHaveLength(0);
    expect(screen.queryAllByText(/F ~ I/)).toHaveLength(0);
    expect(screen.queryAllByText(/검산표/)).toHaveLength(0);

    // Claimed card A shows cheeky taken message and blocks new signup
    const cardA = screen.getByTestId('package-card-A');
    expect(cardA).toHaveTextContent('아쉽네요, 선점자님이 먼저 가져가버렸어요');
    expect(within(cardA).getByRole('button', { name: /마감/ })).toBeDisabled();

    // Poking a taken card fires cheeky taunt toast
    await user.click(cardA);
    expect(await screen.findByText(/미련을 버리세요/)).toBeInTheDocument();

    // No group split headings anywhere
    expect(screen.queryAllByText(/그룹 1/)).toHaveLength(0);
    expect(screen.queryAllByText(/그룹 2/)).toHaveLength(0);
    expect(screen.queryAllByText(/컵 · 천/)).toHaveLength(0);
    expect(screen.queryAllByText(/금속 · 나무/)).toHaveLength(0);
    expect(screen.queryAllByText(/테이블/)).toHaveLength(0);

    // Clean English object names: Cup, Fabric, Metal Cube, Wooden Cube
    // and exact L, R (n-1) / L, C, R (n-2) / LR, LC, RC (n-3) notation across all 4 items
    const cardC = screen.getByTestId('package-card-C');
    expect(cardC).toHaveTextContent('L, C, R');
    expect(cardC).toHaveTextContent('L 20회 · C 20회 · R 20회');
    expect(cardC).toHaveTextContent('L, R');
    expect(cardC).toHaveTextContent('L 20회 · R 20회');

    const cardD = screen.getByTestId('package-card-D');
    expect(cardD).toHaveTextContent('Cup (큐브 2개) 60회 + Fabric 40회');
    expect(cardD).toHaveTextContent('LR, LC, RC');
    expect(cardD).toHaveTextContent('LR 20회 · LC 20회 · RC 20회');

    const cardF = screen.getByTestId('package-card-F');
    expect(cardF).toHaveTextContent('Metal Cube 40회 + Wooden Cube 60회');
    expect(cardF).toHaveTextContent('L, C, R');

    const cardG = screen.getByTestId('package-card-G');
    expect(cardG).toHaveTextContent('Metal Cube 40회 + Wooden Cube (큐브 2개) 60회');
    expect(cardG).toHaveTextContent('LR, LC, RC');
    expect(cardG).toHaveTextContent('LR 20회 · LC 20회 · RC 20회');

    const cardI = screen.getByTestId('package-card-I');
    expect(cardI).toHaveTextContent('Metal Cube (큐브 2개) 60회 + Wooden Cube 40회');
    expect(cardI).toHaveTextContent('LR, LC, RC');

    // Open card E shows 2-3 Fabric (큐브 2개) (LR 30 · LC 30 · RC 30) and opens modal with pre-filled fixed taunt comment
    const cardE = screen.getByTestId('package-card-E');
    expect(cardE).toHaveTextContent('Cup 10회 + Fabric (큐브 2개) 90회');
    expect(cardE).toHaveTextContent('LR 30회 · LC 30회 · RC 30회');
    await user.click(within(cardE).getByRole('button', { name: '신청하기' }));

    const dialog = screen.getByRole('dialog');
    const commentInput = within(dialog).getByLabelText(/늦게 온 사람들에게 남길 한마디/) as HTMLInputElement;
    expect(commentInput.value).toBe(DEFAULT_TAUNT_COMMENT);

    // Submit using the default fixed taunt comment without retyping it
    await user.type(within(dialog).getByLabelText(/이름/), '홍길동');
    await user.type(within(dialog).getByLabelText(/4자리 PIN/), '2580');
    await user.click(within(dialog).getByRole('button', { name: /신청 확정/ }));

    expect(await within(cardE).findByText('홍길동')).toBeInTheDocument();
    expect(cardE).toHaveTextContent(DEFAULT_TAUNT_COMMENT);
    expect(within(cardE).getByRole('button', { name: /마감/ })).toBeDisabled();

    // Opening Admin modal must NEVER display any password value or hint like admin1234
    await user.click(screen.getByRole('button', { name: '관리' }));
    const adminDialog = screen.getByRole('dialog');
    expect(adminDialog).not.toHaveTextContent('admin1234');

    store.close();
  });

  it('handles race-condition conflict (409) when someone else grabs the slot first, and supports PIN self-cancel', async () => {
    const { store, fakeFetch } = setupConnectedHarness();
    const user = userEvent.setup();

    render(
      <SignupDashboard
        initialState={store.getPublicState()}
        fetchImpl={fakeFetch}
        disableSse
      />
    );

    const cardB = screen.getByTestId('package-card-B');
    await user.click(within(cardB).getByRole('button', { name: '신청하기' }));

    // While modal is open, another user claims package B on the server first!
    store.claimPackage({ packageId: 'B', applicantName: '빠른신청자', pin: '9999' });

    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/이름/), '느린신청자');
    await user.type(within(dialog).getByLabelText(/4자리 PIN/), '1234');
    await user.click(within(dialog).getByRole('button', { name: /신청 확정/ }));

    expect(
      await screen.findByText(/입력하시는 사이에 빠른신청자님이 먼저 가져가버렸어요/)
    ).toBeInTheDocument();
    expect(await within(cardB).findByText('빠른신청자')).toBeInTheDocument();
    expect(within(cardB).getByRole('button', { name: /마감/ })).toBeDisabled();

    // PIN self-cancellation
    await user.click(within(cardB).getByRole('button', { name: '취소' }));
    const cancelDialog = screen.getByRole('dialog');
    const pinInput = within(cancelDialog).getByLabelText(/4자리 PIN/);
    await user.type(pinInput, '0000');
    await user.click(within(cancelDialog).getByRole('button', { name: /신청 취소하기/ }));

    expect(await within(cancelDialog).findByText(/일치하지 않습니다/)).toBeInTheDocument();

    await user.clear(pinInput);
    await user.type(pinInput, '9999');
    await user.click(within(cancelDialog).getByRole('button', { name: /신청 취소하기/ }));

    expect(await within(cardB).findByRole('button', { name: '신청하기' })).toBeEnabled();

    store.close();
  });

  it('keeps a single persistent EventSource subscription across UI re-renders when using default fetchImpl', async () => {
    const { store, fakeFetch } = setupConnectedHarness();
    vi.spyOn(window, 'fetch').mockImplementation(fakeFetch);

    let constructedCount = 0;
    class FakeEventSource {
      onerror: (() => void) | null = null;
      constructor(_url: string) {
        constructedCount += 1;
      }
      addEventListener() {}
      removeEventListener() {}
      close() {}
    }
    vi.stubGlobal('EventSource', FakeEventSource);

    const user = userEvent.setup();
    render(<SignupDashboard initialState={store.getPublicState()} />);
    expect(constructedCount).toBe(1);

    const cardC = screen.getByTestId('package-card-C');
    await user.click(within(cardC).getByRole('button', { name: '신청하기' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/이름/), '안정연결');
    await user.type(within(dialog).getByLabelText(/4자리 PIN/), '1357');
    await user.click(within(dialog).getByRole('button', { name: /신청 확정/ }));

    expect(await within(cardC).findByText('안정연결')).toBeInTheDocument();
    expect(constructedCount).toBe(1);

    store.close();
  });

  it('automatically activates claim buttons at opensAt and locks them at closesAt without reload', () => {
    vi.useFakeTimers();
    const baseNow = new Date('2026-12-18T10:59:55.000Z');
    vi.setSystemTime(baseNow);

    const store = new ClaimStore(':memory:');
    const opensAt = new Date('2026-12-18T11:00:00.000Z').toISOString();
    const closesAt = new Date('2026-12-18T11:00:10.000Z').toISOString();
    store.updateSettings({ isOpen: true, opensAt, closesAt });

    const { fakeFetch } = setupConnectedHarness();
    render(
      <SignupDashboard
        initialState={store.getPublicState()}
        fetchImpl={fakeFetch}
        disableSse
      />
    );

    const cardA = screen.getByTestId('package-card-A');

    // 5 seconds before opensAt: disabled waiting button
    expect(within(cardA).getByRole('button', { name: /오픈 대기/ })).toBeDisabled();

    // Advance 6 seconds -> past opensAt: button automatically turns into enabled '신청하기'!
    act(() => {
      vi.advanceTimersByTime(6_000);
    });
    expect(within(cardA).getByRole('button', { name: '신청하기' })).toBeEnabled();

    // Advance another 10 seconds -> past closesAt: button automatically locks ('신청 마감')!
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(within(cardA).getByRole('button', { name: /신청 마감/ })).toBeDisabled();

    store.close();
  });
});
