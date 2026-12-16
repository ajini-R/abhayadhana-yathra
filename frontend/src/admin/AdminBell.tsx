import { useCallback } from 'react';
import NotificationBell from '../components/NotificationBell';
import { formatRupees } from '../lib/money';
import { useNotifications, type AppNotification } from '../lib/realtime';
import { useToast } from './ui';

const KIND: Record<string, string> = { testimonial: 'testimonial', suggestion: 'suggestion', complaint: 'complaint' };
const MONEY: Record<string, string> = { expense: 'an expense', donation: 'a donation', income: 'other income' };

/** The admin area is in English, so admin messages are written here in English. */
export function describeForAdmin(n: AppNotification): string {
  const d = n.data as Record<string, string>;
  switch (n.type) {
    case 'volunteer.applied': return `${d.name} applied to volunteer`;
    case 'feedback.received': return `New ${KIND[d.kind ?? ''] ?? 'feedback'} is waiting for you`;
    case 'project.join_requested': return `${d.name} asked to join ${d.projectTitle}`;
    case 'finance.treasurer_record': return `${d.who} (Treasurer) ${d.action} ${MONEY[d.kind ?? ''] ?? 'a record'} of ${formatRupees(d.amount)}`;
    default: return 'New notification';
  }
}

/** Bell for the admin sidebar. `onAny` lets the sidebar refresh its "waiting" badges at the same moment. */
export default function AdminBell({ onAny }: { onAny?: () => void }) {
  const toast = useToast();
  const onNew = useCallback((n: AppNotification) => {
    toast(describeForAdmin(n));
    onAny?.();
  }, [toast, onAny]);
  const { items, unread, signedIn, markRead, markAll } = useNotifications(onNew);
  if (!signedIn) return null;
  return (
    <NotificationBell items={items} unread={unread} describe={describeForAdmin} tone="dark" align="left" lang="en"
      onRead={(id) => void markRead(id)} onReadAll={() => void markAll()}
      labels={{
        title: 'Notifications', empty: 'Nothing new. New volunteers, feedback and join requests will appear here.',
        markAll: 'Mark all as read', unread: (c) => `${c} unread`,
        open: (c) => (c ? `Notifications, ${c} unread` : 'Notifications'),
      }} />
  );
}
