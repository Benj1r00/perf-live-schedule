import { CalendarClock, Radio } from 'lucide-react';
import { memo } from 'react';

import { useClockStore } from './clock-store';
import { formatStartsIn, type ScheduleItem } from './schedule';

interface NextSessionBannerProps {
  next: ScheduleItem | undefined;
  liveCount: number;
}

function NextSessionCountdown({ startsAt }: { startsAt: string }) {
  const label = useClockStore((s) => formatStartsIn(startsAt, s.now));
  return <span className="text-muted-foreground tabular-nums">{` · ${label}`}</span>;
}

export const NextSessionBanner = memo(function NextSessionBanner({
  next,
  liveCount,
}: NextSessionBannerProps) {
  if (liveCount === 0 && !next) return null;
  return (
    <div
      role="status"
      className="bg-card flex flex-col gap-1 rounded-2xl border px-4 py-3 text-sm shadow-sm"
    >
      {liveCount > 0 && (
        <span className="text-live inline-flex items-center gap-2 font-medium">
          <Radio className="size-4" aria-hidden />
          {liveCount === 1 ? '1 session is live now' : `${liveCount} sessions are live now`}
        </span>
      )}
      {next && (
        <span className="inline-flex items-center gap-2">
          <CalendarClock className="text-muted-foreground size-4" aria-hidden />
          <span>
            Next: <span className="font-medium">{next.session.title}</span>
            <NextSessionCountdown startsAt={next.session.startsAt} />
          </span>
        </span>
      )}
    </div>
  );
});
