import { type LiveSessionDto, LiveSessionStatus } from '@edtech/shared';
import { Check, Loader2, Users, Video } from 'lucide-react';
import { type CSSProperties, memo } from 'react';

import { LiveSessionStatusBadge } from '@/components/status-badges';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { formatDateTimeRange } from '@/lib/dates';
import { cn } from '@/lib/utils';

import { useClockStore } from './clock-store';
import { DayStrip } from './day-strip';
import { formatEndedAgo, formatEndsIn, formatStartsIn, type SessionPhase } from './schedule';
import { SessionActions } from './session-actions';

/** The api answers 409 for these. */
const NOT_JOINABLE: readonly LiveSessionStatus[] = [
  LiveSessionStatus.Completed,
  LiveSessionStatus.Cancelled,
];

/** Badge status follows the clock: a scheduled session shows as live once it starts. */
const PHASE_STATUS: Record<SessionPhase, LiveSessionStatus | null> = {
  upcoming: null,
  live: LiveSessionStatus.Live,
  ended: LiveSessionStatus.Completed,
  cancelled: LiveSessionStatus.Cancelled,
};

interface SessionRowProps {
  session: LiveSessionDto;
  phase: SessionPhase;
  canJoin: boolean;
  joining: boolean;
  joinDisabled: boolean;
  onJoin: (session: LiveSessionDto) => void;
  style?: CSSProperties;
}

function timingLabel(session: LiveSessionDto, phase: SessionPhase, now: number): string {
  switch (phase) {
    case 'upcoming':
      return formatStartsIn(session.startsAt, now);
    case 'live':
      return formatEndsIn(session.endsAt, now);
    case 'ended':
      return formatEndedAgo(session.endsAt, now);
    case 'cancelled':
      return 'Cancelled';
  }
}

function SessionTiming({ session, phase }: { session: LiveSessionDto; phase: SessionPhase }) {
  const label = useClockStore((s) => timingLabel(session, phase, s.now));
  return (
    <span className={cn('text-sm', phase === 'live' && 'text-live font-medium')}>{label}</span>
  );
}

export const SessionRow = memo(function SessionRow({
  session,
  phase,
  canJoin,
  joining,
  joinDisabled,
  onJoin,
  style,
}: SessionRowProps) {
  const joinable = !NOT_JOINABLE.includes(session.status);
  const live = phase === 'live';

  return (
    <TableRow
      style={style}
      data-phase={phase}
      className={cn(
        'animate-in fade-in fill-mode-both max-md:bg-card max-md:grid max-md:grid-cols-[1fr_auto] max-md:gap-x-4 max-md:gap-y-2 max-md:rounded-2xl max-md:border max-md:p-4 max-md:shadow-sm max-md:last:border',
        live && 'bg-live/5 max-md:border-live/40',
        phase === 'ended' && 'text-muted-foreground',
      )}
    >
      <TableCell className="font-medium max-md:col-span-2 max-md:p-0 max-md:text-base max-md:whitespace-normal">
        {session.title}
        <div className="text-muted-foreground mt-0.5 inline-flex items-center gap-1 text-xs font-normal md:flex">
          <Users className="size-3.5" aria-hidden />
          {session.attendeeCount} joined
        </div>
      </TableCell>
      <TableCell className="text-muted-foreground tabular-nums max-md:col-span-2 max-md:p-0 max-md:whitespace-normal">
        {formatDateTimeRange(session.startsAt, session.endsAt)}
        <DayStrip startsAt={session.startsAt} endsAt={session.endsAt} />
      </TableCell>
      <TableCell className="tabular-nums max-md:col-span-2 max-md:p-0">
        <SessionTiming session={session} phase={phase} />
      </TableCell>
      <TableCell className="max-md:p-0">
        <LiveSessionStatusBadge status={PHASE_STATUS[phase] ?? session.status} />
      </TableCell>
      <TableCell className="max-md:p-0 max-md:text-right max-md:text-sm">
        <span className="text-muted-foreground md:hidden">Attended: </span>
        {session.attended ? (
          <span className="text-success inline-flex items-center gap-1 font-medium">
            <Check className="size-4" aria-hidden /> Yes
          </span>
        ) : (
          <span className="text-muted-foreground">No</span>
        )}
      </TableCell>
      <TableCell className="max-md:col-span-2 max-md:p-0">
        <div className="flex items-center justify-end gap-1">
          {canJoin && joinable && (
            <Button
              size="sm"
              variant={live ? 'default' : 'outline'}
              className="max-md:flex-1"
              disabled={joinDisabled}
              aria-label={`Join ${session.title}`}
              onClick={() => onJoin(session)}
            >
              {joining ? <Loader2 className="animate-spin" aria-hidden /> : <Video aria-hidden />}
              Join
            </Button>
          )}
          <SessionActions session={session} />
        </div>
      </TableCell>
    </TableRow>
  );
});
