'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Button, NotificationsNav } from '@/components/notifications/notifications-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { notificationsApi } from '@/lib/notifications-api';

export default function NotificationsInboxPage() {
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);

  const inboxQuery = useQuery({
    queryKey: ['notifications', 'inbox', unreadOnly],
    queryFn: () => notificationsApi.getInbox(unreadOnly),
  });

  const readMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.markAsRead(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const readAllMutation = useMutation({
    mutationFn: () => notificationsApi.markAllAsRead(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const items = inboxQuery.data?.items ?? [];

  return (
    <WorkspaceShell
      title="Notification Inbox"
      subtitle={`Unread notifications: ${inboxQuery.data?.unreadCount ?? 0}`}
      breadcrumbs={[
        { label: 'Notifications', href: '/organization/notifications' },
        { label: 'Inbox' },
      ]}
    >
      <NotificationsNav />

      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={unreadOnly ? 'outline' : 'primary'}
              onClick={() => setUnreadOnly(false)}
            >
              All
            </Button>
            <Button
              size="sm"
              variant={unreadOnly ? 'primary' : 'outline'}
              onClick={() => setUnreadOnly(true)}
            >
              Unread Only
            </Button>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => readAllMutation.mutate()}
            disabled={readAllMutation.isPending}
          >
            Mark All as Read
          </Button>
        </div>

        <div className="space-y-2">
          {items.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No in-app notifications.
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className={`rounded-lg border p-3 flex items-start justify-between gap-3 ${
                  item.readAt
                    ? 'border-slate-200 bg-white'
                    : 'border-[#0f2942]/30 bg-slate-50'
                }`}
              >
                <div className="space-y-1 text-xs">
                  <div className="font-semibold text-slate-900">
                    {item.renderedSubject ?? item.eventKey}
                  </div>
                  <div className="text-slate-600">{item.renderedBody}</div>
                  <div className="text-[11px] text-slate-400">
                    {String(item.createdAt).slice(0, 19).replace('T', ' ')}
                    {item.deepLink ? (
                      <Link href={item.deepLink} className="ml-3 text-[#0f2942] underline">
                        Open
                      </Link>
                    ) : null}
                  </div>
                </div>
                {!item.readAt ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => readMutation.mutate(item.id)}
                  >
                    Mark Read
                  </Button>
                ) : (
                  <span className="text-[11px] text-slate-400">Read</span>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </WorkspaceShell>
  );
}

