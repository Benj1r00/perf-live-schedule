import { API_ROUTES, LiveSessionStatus } from '@edtech/shared';
import { waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PATHS } from '@/app/paths';
import { COURSES, db, USERS } from '@/test/db';
import { renderApp, screen } from '@/test/render';
import { countRequests } from '@/test/server';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function seedCourseSessions(now: number) {
  db.liveSessions = [
    {
      id: 'ls-ended',
      courseId: COURSES.typescript,
      title: 'Intro Q&A',
      startsAt: new Date(now - 2 * DAY - HOUR).toISOString(),
      endsAt: new Date(now - 2 * DAY).toISOString(),
      status: LiveSessionStatus.Completed,
    },
    {
      id: 'ls-live',
      courseId: COURSES.typescript,
      title: 'Live coding lab',
      startsAt: new Date(now - 15 * MINUTE).toISOString(),
      endsAt: new Date(now + 45 * MINUTE).toISOString(),
      status: LiveSessionStatus.Scheduled,
    },
    {
      id: 'ls-soon',
      courseId: COURSES.typescript,
      title: 'Testing clinic',
      startsAt: new Date(now + 2 * HOUR).toISOString(),
      endsAt: new Date(now + 3 * HOUR).toISOString(),
      status: LiveSessionStatus.Scheduled,
    },
    {
      id: 'ls-cancelled',
      courseId: COURSES.typescript,
      title: 'Cancelled workshop',
      startsAt: new Date(now + 3 * DAY).toISOString(),
      endsAt: new Date(now + 3 * DAY + HOUR).toISOString(),
      status: LiveSessionStatus.Cancelled,
    },
  ];
  db.attendance = new Set([`ls-ended:${USERS.student.id}`]);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('LiveSessionsPage', () => {
  it('renders live status, countdowns, next session banner, and attendance', async () => {
    seedCourseSessions(Date.now());
    renderApp(PATHS.liveSessions(COURSES.typescript), { as: 'student' });

    await screen.findByText('Live coding lab');

    const banner = screen.getByRole('status');
    expect(within(banner).getByText('1 session is live now')).toBeInTheDocument();
    expect(within(banner).getByText('Testing clinic')).toBeInTheDocument();
    expect(within(banner).getByText(/Starts in \d+:\d{2}:\d{2}/)).toBeInTheDocument();

    const table = screen.getByRole('table');
    const liveRow = within(table).getByText('Live coding lab').closest('tr');
    expect(liveRow).not.toBeNull();
    expect(within(liveRow!).getByText('Live now')).toBeInTheDocument();
    expect(within(liveRow!).getByText(/Ends .+ \(in \d+:\d{2}\)/)).toBeInTheDocument();
    expect(within(liveRow!).getByRole('button', { name: 'Join Live coding lab' })).toBeEnabled();

    const soonRow = within(table).getByText('Testing clinic').closest('tr');
    expect(soonRow).not.toBeNull();
    expect(within(soonRow!).getByText('Scheduled')).toBeInTheDocument();
    expect(within(soonRow!).getByText(/Starts in \d+:\d{2}:\d{2}/)).toBeInTheDocument();

    const endedRow = within(table).getByText('Intro Q&A').closest('tr');
    expect(endedRow).not.toBeNull();
    expect(within(endedRow!).getByText('Finished')).toBeInTheDocument();
    expect(within(endedRow!).getByText('Yes')).toBeInTheDocument();
    expect(within(endedRow!).queryByRole('button', { name: /Join/ })).not.toBeInTheDocument();

    const cancelledRow = within(table).getByText('Cancelled workshop').closest('tr');
    expect(cancelledRow).not.toBeNull();
    expect(within(cancelledRow!).getAllByText('Cancelled').length).toBeGreaterThanOrEqual(1);
    expect(within(cancelledRow!).queryByRole('button', { name: /Join/ })).not.toBeInTheDocument();
  });

  it('filters sessions by search input and shows empty state when nothing matches', async () => {
    seedCourseSessions(Date.now());
    const { user } = renderApp(PATHS.liveSessions(COURSES.typescript), { as: 'student' });

    await screen.findByText('Live coding lab');
    const search = screen.getByRole('searchbox', { name: 'Find a session' });

    await user.type(search, 'clinic');
    expect(within(screen.getByRole('table')).getByText('Testing clinic')).toBeInTheDocument();
    expect(screen.queryByText('Live coding lab')).not.toBeInTheDocument();
    expect(screen.queryByText('Intro Q&A')).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'nonexistent');
    expect(screen.getByText('No sessions match your search')).toBeInTheDocument();

    await user.clear(search);
    const tableAfterClear = screen.getByRole('table');
    expect(within(tableAfterClear).getByText('Live coding lab')).toBeInTheDocument();
    expect(within(tableAfterClear).getByText('Testing clinic')).toBeInTheDocument();
  });

  it('joins a session, records attendance, and shows the room dialog', async () => {
    seedCourseSessions(Date.now());
    const { user } = renderApp(PATHS.liveSessions(COURSES.typescript), { as: 'student' });

    await screen.findByText('Live coding lab');
    const liveRow = screen.getByText('Live coding lab').closest('tr')!;
    expect(within(liveRow).getByText('0 joined')).toBeInTheDocument();
    expect(within(liveRow).getByText('No')).toBeInTheDocument();

    await user.click(within(liveRow).getByRole('button', { name: 'Join Live coding lab' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('You are in')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Open room' })).toHaveAttribute(
      'href',
      'https://live.example.test/rooms/ls-live',
    );

    await waitFor(() => {
      expect(within(liveRow).getByText('1 joined')).toBeInTheDocument();
      expect(within(liveRow).getByText('Yes')).toBeInTheDocument();
    });
  });

  it('auto-refreshes the schedule and updates countdown and phase over time', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const startNow = Date.now();
    vi.setSystemTime(startNow);

    db.liveSessions = [
      {
        id: 'ls-transition',
        courseId: COURSES.typescript,
        title: 'Starting soon lab',
        startsAt: new Date(startNow + 20 * SECOND).toISOString(),
        endsAt: new Date(startNow + HOUR).toISOString(),
        status: LiveSessionStatus.Scheduled,
      },
    ];
    db.attendance = new Set();

    renderApp(PATHS.liveSessions(COURSES.typescript), { as: 'student' });

    const table = await screen.findByRole('table');
    const row = within(table).getByText('Starting soon lab').closest('tr')!;
    expect(within(row).getByText('Scheduled')).toBeInTheDocument();

    const listPath = API_ROUTES.courses.liveSessions(COURSES.typescript);
    const initialFetches = countRequests(`GET ${listPath}`);

    // Advance 5 seconds: polling refreshes the schedule from the API.
    db.liveSessions[0]!.title = 'Starting soon lab (updated)';
    await vi.advanceTimersByTimeAsync(5 * SECOND);

    await within(table).findByText('Starting soon lab (updated)');
    expect(countRequests(`GET ${listPath}`)).toBeGreaterThan(initialFetches);

    // Advance remaining 15 seconds (20 s total): the clock tick transitions the session to Live now.
    await vi.advanceTimersByTimeAsync(15 * SECOND);
    expect(within(row).getByText('Live now')).toBeInTheDocument();
  });

  it('ticks live and upcoming countdowns every second and transitions Live now to Finished', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const startNow = Date.now();
    vi.setSystemTime(startNow);

    db.liveSessions = [
      {
        id: 'ls-ending',
        courseId: COURSES.typescript,
        title: 'Ending soon lab',
        startsAt: new Date(startNow - 5 * MINUTE).toISOString(),
        endsAt: new Date(startNow + 25 * SECOND).toISOString(),
        status: LiveSessionStatus.Live,
      },
      {
        id: 'ls-next',
        courseId: COURSES.typescript,
        title: 'Upcoming workshop',
        startsAt: new Date(startNow + 60 * SECOND).toISOString(),
        endsAt: new Date(startNow + HOUR).toISOString(),
        status: LiveSessionStatus.Scheduled,
      },
    ];
    db.attendance = new Set();

    renderApp(PATHS.liveSessions(COURSES.typescript), { as: 'student' });

    const table = await screen.findByRole('table');
    const endingRow = within(table).getByText('Ending soon lab').closest('tr')!;
    const upcomingRow = within(table).getByText('Upcoming workshop').closest('tr')!;
    const banner = screen.getByRole('status');

    expect(within(banner).getByText('1 session is live now')).toBeInTheDocument();
    expect(within(endingRow).getByText('Live now')).toBeInTheDocument();

    const extractSeconds = (text: string): number => {
      const match = /in (\d{2}):(\d{2})/.exec(text);
      if (!match) throw new Error(`No countdown in "${text}"`);
      return Number(match[1]) * 60 + Number(match[2]);
    };

    const initialEndsText = within(endingRow).getByText(/Ends .+ \(in \d+:\d{2}\)/).textContent!;
    const initialStartsText = within(upcomingRow).getByText(/Starts in \d+:\d{2}/).textContent!;
    const initialBannerText = within(banner).getByText(/Starts in \d+:\d{2}/).textContent!;

    await vi.advanceTimersByTimeAsync(1 * SECOND);

    const nextEndsText = within(endingRow).getByText(/Ends .+ \(in \d+:\d{2}\)/).textContent!;
    const nextStartsText = within(upcomingRow).getByText(/Starts in \d+:\d{2}/).textContent!;
    const nextBannerText = within(banner).getByText(/Starts in \d+:\d{2}/).textContent!;

    expect(extractSeconds(nextEndsText)).toBeLessThan(extractSeconds(initialEndsText));
    expect(extractSeconds(nextStartsText)).toBeLessThan(extractSeconds(initialStartsText));
    expect(extractSeconds(nextBannerText)).toBeLessThan(extractSeconds(initialBannerText));

    // Advance past endsAt (25 s total): status transitions to Finished and live badge disappears.
    await vi.advanceTimersByTimeAsync(25 * SECOND);
    expect(within(endingRow).getByText('Finished')).toBeInTheDocument();
    expect(within(banner).queryByText(/live now/i)).not.toBeInTheDocument();
  });

  it('opens the row actions dropdown menu with calendar and copy options', async () => {
    seedCourseSessions(Date.now());
    const { user } = renderApp(PATHS.liveSessions(COURSES.typescript), { as: 'student' });

    await screen.findByText('Live coding lab');
    await user.click(screen.getByRole('button', { name: 'More actions for Live coding lab' }));

    expect(await screen.findByRole('menuitem', { name: 'Add to calendar' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Copy details' })).toBeInTheDocument();
  });

  it('hides join buttons for admins who can view but not join sessions', async () => {
    seedCourseSessions(Date.now());
    renderApp(PATHS.liveSessions(COURSES.typescript), { as: 'admin' });

    await screen.findByText('Live coding lab');
    expect(screen.queryByRole('button', { name: /Join/ })).not.toBeInTheDocument();
  });
});
