import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DayStrip } from './day-strip';
import * as schedule from './schedule';
import { formatHour } from './schedule';

const HOUR = 60 * 60 * 1000;

describe('DayStrip', () => {
  it('renders 24 hour cells with locale titles and marks busy hours including partial overlaps', () => {
    const dayStart = new Date(2026, 10, 10, 0, 0, 0, 0).getTime();
    const startsAt = new Date(2026, 10, 10, 9, 30, 0, 0).toISOString();
    const endsAt = new Date(2026, 10, 10, 11, 15, 0, 0).toISOString();
    const now = new Date(2026, 10, 10, 10, 45, 0, 0).getTime();

    const { container } = render(<DayStrip startsAt={startsAt} endsAt={endsAt} now={now} />);
    const strip = container.firstElementChild as HTMLElement;
    const cells = Array.from(strip.querySelectorAll('span'));

    expect(strip).toHaveAttribute('aria-hidden', 'true');
    expect(cells).toHaveLength(24);

    cells.forEach((cell, hour) => {
      expect(cell).toHaveAttribute('title', formatHour(dayStart + hour * HOUR));

      const isBusy = hour >= 9 && hour <= 11;
      expect(cell).toHaveClass(isBusy ? 'bg-primary' : 'bg-muted');
      expect(cell).not.toHaveClass(isBusy ? 'bg-muted' : 'bg-primary');

      if (hour === 10) {
        expect(cell).toHaveClass('ring-live', 'ring-1', 'ring-offset-1');
      } else {
        expect(cell).not.toHaveClass('ring-live');
      }
    });
  });

  it('respects exact hour boundaries for busy slots and current hour', () => {
    const startsAt = new Date(2026, 10, 10, 9, 0, 0, 0).toISOString();
    const endsAt = new Date(2026, 10, 10, 10, 0, 0, 0).toISOString();
    const now = new Date(2026, 10, 10, 10, 0, 0, 0).getTime();

    const { container } = render(<DayStrip startsAt={startsAt} endsAt={endsAt} now={now} />);
    const cells = Array.from(container.querySelectorAll('span'));

    expect(cells[8]).toHaveClass('bg-muted');
    expect(cells[9]).toHaveClass('bg-primary');
    expect(cells[10]).toHaveClass('bg-muted');

    expect(cells[9]).not.toHaveClass('ring-live');
    expect(cells[10]).toHaveClass('ring-live');
    expect(cells[11]).not.toHaveClass('ring-live');
  });

  it('does not highlight any hour when now is on a different day', () => {
    const startsAt = new Date(2026, 10, 10, 14, 0, 0, 0).toISOString();
    const endsAt = new Date(2026, 10, 10, 15, 0, 0, 0).toISOString();

    const yesterday = new Date(2026, 10, 9, 14, 30, 0, 0).getTime();
    const { container, rerender } = render(
      <DayStrip startsAt={startsAt} endsAt={endsAt} now={yesterday} />,
    );
    expect(container.querySelectorAll('.ring-live')).toHaveLength(0);

    const tomorrow = new Date(2026, 10, 11, 14, 30, 0, 0).getTime();
    rerender(<DayStrip startsAt={startsAt} endsAt={endsAt} now={tomorrow} />);
    expect(container.querySelectorAll('.ring-live')).toHaveLength(0);
  });

  it('updates highlighted hour only when now crosses into a new hour', () => {
    const startsAt = new Date(2026, 10, 10, 14, 0, 0, 0).toISOString();
    const endsAt = new Date(2026, 10, 10, 16, 0, 0, 0).toISOString();

    const t1 = new Date(2026, 10, 10, 14, 10, 0, 0).getTime();
    const { container, rerender } = render(
      <DayStrip startsAt={startsAt} endsAt={endsAt} now={t1} />,
    );
    let cells = Array.from(container.querySelectorAll('span'));
    expect(cells[14]).toHaveClass('ring-live');
    expect(cells[15]).not.toHaveClass('ring-live');

    const t2 = new Date(2026, 10, 10, 14, 10, 1, 0).getTime();
    rerender(<DayStrip startsAt={startsAt} endsAt={endsAt} now={t2} />);
    cells = Array.from(container.querySelectorAll('span'));
    expect(cells[14]).toHaveClass('ring-live');
    expect(cells[15]).not.toHaveClass('ring-live');

    const t3 = new Date(2026, 10, 10, 15, 0, 0, 0).getTime();
    rerender(<DayStrip startsAt={startsAt} endsAt={endsAt} now={t3} />);
    cells = Array.from(container.querySelectorAll('span'));
    expect(cells[14]).not.toHaveClass('ring-live');
    expect(cells[15]).toHaveClass('ring-live');
  });

  it('does not recompute hour slots across second ticks or hour transitions', () => {
    const startsAt = new Date(2026, 10, 10, 14, 0, 0, 0).toISOString();
    const endsAt = new Date(2026, 10, 10, 16, 0, 0, 0).toISOString();
    const formatHourSpy = vi.spyOn(schedule, 'formatHour');

    const t1 = new Date(2026, 10, 10, 14, 10, 0, 0).getTime();
    const { container, rerender } = render(
      <DayStrip startsAt={startsAt} endsAt={endsAt} now={t1} />,
    );
    expect(formatHourSpy).toHaveBeenCalledTimes(24);

    // Same hour (+1 s, +59 s): slots are not recomputed and highlighted hour stays 14.
    rerender(<DayStrip startsAt={startsAt} endsAt={endsAt} now={t1 + 1000} />);
    rerender(<DayStrip startsAt={startsAt} endsAt={endsAt} now={t1 + 59_000} />);
    expect(formatHourSpy).toHaveBeenCalledTimes(24);
    expect(container.querySelectorAll('span')[14]).toHaveClass('ring-live');

    // Next hour: highlight moves to hour 15, while static slots stay cached.
    const tNextHour = new Date(2026, 10, 10, 15, 0, 0, 0).getTime();
    rerender(<DayStrip startsAt={startsAt} endsAt={endsAt} now={tNextHour} />);
    expect(formatHourSpy).toHaveBeenCalledTimes(24);
    expect(container.querySelectorAll('span')[14]).not.toHaveClass('ring-live');
    expect(container.querySelectorAll('span')[15]).toHaveClass('ring-live');
  });
});
