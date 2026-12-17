import { useCallback, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useNotifications, type AppNotification } from '../lib/realtime';
import NotificationBell from './NotificationBell';

type Tr = Partial<Record<'en' | 'si' | 'ta', string>>;
/** Titles are saved in every language; show the reader's, or English if it is empty. */
const pickTr = (v: unknown, lang: string) => (typeof v === 'object' && v ? ((v as Tr)[lang as 'en'] || (v as Tr).en || '') : String(v ?? ''));

/**
 * The volunteer's bell in the public header (Step 10). Hidden for visitors and for the admin
 * (the admin has their own bell in the admin area).
 */
export default function VolunteerBell() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [flash, setFlash] = useState('');

  const describe = useCallback((n: AppNotification) => {
    const d = n.data;
    const project = pickTr(d.projectTitle, lang);
    switch (n.type) {
      case 'volunteer.approved': return t('notify.approved');
      case 'volunteer.position': return t('notify.position', { position: t(`volunteer.me.positions.${String(d.position)}`) });
      case 'project.join_decided':
        return d.status === 'approved'
          ? t('notify.joined', { project, role: t(`project.roles.${String(d.role ?? 'member')}`) })
          : t('notify.notJoined', { project });
      case 'project.role_changed': return t('notify.roleChanged', { project, role: t(`project.roles.${String(d.role)}`) });
      case 'project.update': return t('notify.update', { project, title: pickTr(d.articleTitle, lang) });
      default: return t('notify.generic');
    }
  }, [t, lang]);

  const onNew = useCallback((n: AppNotification) => { setFlash(describe(n)); }, [describe]);
  const { items, unread, signedIn, role, markRead, markAll } = useNotifications(onNew);
  // The pop-up message disappears by itself after 6 seconds.
  useEffect(() => {
    if (!flash) return;
    const id = setTimeout(() => setFlash(''), 6000);
    return () => { clearTimeout(id); };
  }, [flash]);

  if (!signedIn || role !== 'volunteer') return null;
  return (
    <>
      <NotificationBell items={items} unread={unread} describe={describe} lang={lang}
        onRead={(id) => void markRead(id)} onReadAll={() => void markAll()}
        labels={{
          title: t('notify.title'), empty: t('notify.empty'), markAll: t('notify.markAll'),
          unread: (c) => t('notify.unread', { count: c }),
          open: (c) => (c ? t('notify.openUnread', { count: c }) : t('notify.title')),
        }} />
      {/* role="status": screen readers read the new message aloud without moving the focus.
          createPortal draws it directly in <body>: inside the header (which has a blur effect),
          "position: fixed" would be measured from the header instead of the screen. */}
      {createPortal(
        <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-5 left-1/2 z-50 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2">
          {flash && <p className="rounded-2xl bg-navy px-5 py-4 font-semibold text-white shadow-xl">{flash}</p>}
        </div>,
        document.body,
      )}
    </>
  );
}
