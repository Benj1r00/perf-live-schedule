import {
  ACCESS,
  canAccess,
  type JoinLiveSessionResponse,
  type LiveSessionDto,
} from '@edtech/shared';
import { ArrowLeft, ExternalLink, Globe, Search } from 'lucide-react';
import { type CSSProperties, useCallback, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { PATHS } from '@/app/paths';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { LoadingState } from '@/components/loading-state';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useCourse } from '@/features/catalog/api';
import { useJoinLiveSession, useLiveSessions } from '@/features/live-sessions/api';
import { getTimeZone } from '@/lib/dates';
import { useCurrentUser } from '@/stores/auth-store';

import { NextSessionBanner } from './next-session-banner';
import { SessionRow } from './session-row';
import { useSchedule } from './use-schedule';

/** A course schedule fits on one page; pagination is there for long-running courses. */
const PAGE_SIZE = 50;
const NO_SESSIONS: LiveSessionDto[] = [];
const MAX_STAGGER_INDEX = 10;
const ROW_STYLES: readonly CSSProperties[] = Array.from(
  { length: MAX_STAGGER_INDEX + 1 },
  (_, index) => ({ animationDelay: `${index * 30}ms` }),
);

export default function LiveSessionsPage() {
  const { id = '' } = useParams();
  const user = useCurrentUser();
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const course = useCourse(id);
  const sessions = useLiveSessions(id, { page, pageSize: PAGE_SIZE });
  const join = useJoinLiveSession(id);
  const { mutate: joinSession } = join;
  const [joined, setJoined] = useState<(JoinLiveSessionResponse & { title: string }) | null>(null);
  const [search, setSearch] = useState('');
  const canJoin = canAccess(user?.role, ACCESS.liveSessions.join);

  const items = sessions.data?.items ?? NO_SESSIONS;
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term ? items.filter((s) => s.title.toLowerCase().includes(term)) : items;
  }, [items, search]);
  const schedule = useSchedule(visible);

  const handleJoin = useCallback(
    (session: LiveSessionDto) =>
      joinSession(session.id, {
        onSuccess: (result) => setJoined({ ...result, title: session.title }),
      }),
    [joinSession],
  );

  return (
    <>
      <PageHeader
        eyebrow={
          <Link
            to={PATHS.course(id)}
            className="hover:text-foreground inline-flex items-center gap-1.5 transition-colors"
          >
            <ArrowLeft className="size-4" aria-hidden />
            {course.data?.title ?? 'Back to course'}
          </Link>
        }
        title="Live sessions"
        description={
          <span className="inline-flex items-center gap-1.5 text-sm">
            <Globe className="size-4" aria-hidden />
            Times are shown in your time zone ({getTimeZone()}).
          </span>
        }
        actions={<NextSessionBanner next={schedule.next} liveCount={schedule.liveCount} />}
      />

      {sessions.isPending ? (
        <LoadingState label="Loading live sessions…" />
      ) : sessions.isError ? (
        <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} />
      ) : sessions.data.items.length === 0 ? (
        <EmptyState title="No live sessions scheduled" />
      ) : (
        <>
          <div className="relative mb-4 max-w-sm">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              aria-hidden
            />
            <Input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Find a session"
              aria-label="Find a session"
              className="pl-9"
            />
          </div>
          {schedule.items.length === 0 ? (
            <EmptyState title="No sessions match your search" />
          ) : (
            <div className="md:bg-card md:overflow-hidden md:rounded-2xl md:border md:shadow-sm">
              <Table className="max-md:block">
                <TableHeader className="max-md:hidden">
                  <TableRow>
                    <TableHead>Session</TableHead>
                    <TableHead>When</TableHead>
                    <TableHead>Timing</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Attended</TableHead>
                    <TableHead className="text-right">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="max-md:block max-md:space-y-3">
                  {schedule.items.map((item, index) => (
                    <SessionRow
                      key={item.session.id}
                      session={item.session}
                      phase={item.phase}
                      canJoin={canJoin}
                      joining={join.isPending && join.variables === item.session.id}
                      joinDisabled={join.isPending}
                      onJoin={handleJoin}
                      style={ROW_STYLES[Math.min(index, MAX_STAGGER_INDEX)]}
                    />
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <Pagination
            page={sessions.data.page}
            totalPages={sessions.data.totalPages}
            total={sessions.data.total}
            onPageChange={(next) => setParams({ page: String(next) })}
          />
        </>
      )}

      <Dialog open={joined !== null} onOpenChange={(open) => !open && setJoined(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>You are in</DialogTitle>
            <DialogDescription>
              Attendance for “{joined?.title}” is recorded. Open the room to join the session.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button asChild>
              <a href={joined?.joinUrl} target="_blank" rel="noreferrer">
                <ExternalLink /> Open room
              </a>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
