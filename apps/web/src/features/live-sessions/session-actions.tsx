import { type LiveSessionDto } from '@edtech/shared';
import { CalendarPlus, Copy, MoreHorizontal } from 'lucide-react';
import { memo } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatDateTimeRange } from '@/lib/dates';

/** `2026-11-11T16:00:00.000Z` -> `20261111T160000Z` (iCalendar UTC form). */
function icsDate(iso: string): string {
  return iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function toIcs(session: LiveSessionDto): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Learning platform//Live sessions//EN',
    'BEGIN:VEVENT',
    `UID:${session.id}@learn.test`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(session.startsAt)}`,
    `DTEND:${icsDate(session.endsAt)}`,
    `SUMMARY:${session.title.replace(/[,;\\]/g, (c) => `\\${c}`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

function downloadIcs(session: LiveSessionDto): void {
  const url = URL.createObjectURL(new Blob([toIcs(session)], { type: 'text/calendar' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${session.title.replace(/[^\w-]+/g, '-').toLowerCase()}.ics`;
  link.click();
  URL.revokeObjectURL(url);
}

async function copyDetails(session: LiveSessionDto): Promise<void> {
  await navigator.clipboard.writeText(
    `${session.title}\n${formatDateTimeRange(session.startsAt, session.endsAt)}`,
  );
  toast.success('Session details copied');
}

export const SessionActions = memo(function SessionActions({
  session,
}: {
  session: LiveSessionDto;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`More actions for ${session.title}`}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => downloadIcs(session)}>
          <CalendarPlus aria-hidden /> Add to calendar
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void copyDetails(session)}>
          <Copy aria-hidden /> Copy details
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
