import { useState } from 'react';
import { adminApi, errorText } from './adminApi';
import { useAdminData } from './useAdminData';
import { Field, Notice, Panel, Spinner, btn, inputCls, useConfirm, useToast } from './ui';
import type { ProjectMember, ProjectRole, VolunteerItem } from './types';

export const ROLE_LABEL: Record<ProjectRole, string> = { member: 'Member', coordinator: 'Coordinator', secretary: 'Secretary', treasurer: 'Treasurer' };
const STATUS_LABEL = { requested: 'Asked to join', approved: 'In the team', rejected: 'Not accepted' } as const;
const STATUS_CLS = { requested: 'bg-turmeric text-ink', approved: 'bg-lagoon text-white', rejected: 'bg-hibiscus text-white' } as const;

/** The team of one project, inside the project editor. */
export function ProjectTeam({ projectId }: { projectId: number }) {
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const members = useAdminData<{ data: ProjectMember[] }>(`/projects/${projectId}/members`);
  const volunteers = useAdminData<{ data: VolunteerItem[] }>('/volunteers?status=approved&limit=50');
  const [addId, setAddId] = useState('');
  const [addRole, setAddRole] = useState<ProjectRole>('member');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      toast(done);
      members.reload();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const decide = (m: ProjectMember, status: 'approved' | 'rejected') =>
    run(() => adminApi(`/projects/${projectId}/members/${m.userId}`, { method: 'PATCH', body: { status } }),
      status === 'approved' ? `${m.name} is now in the team` : 'Not accepted');
  const reject = async (m: ProjectMember) => {
    if (!(await confirm({ title: `Not accept ${m.name}?`, text: 'They will see that the team could not add them, and they cannot ask again for this project. You can still add them yourself later.', yes: 'Do not accept' }))) return;
    await decide(m, 'rejected');
  };
  const setRole = (m: ProjectMember, role: ProjectRole) =>
    run(() => adminApi(`/projects/${projectId}/members/${m.userId}`, { method: 'PATCH', body: { role } }), `${m.name} is now ${ROLE_LABEL[role]}`);
  const remove = async (m: ProjectMember) => {
    if (!(await confirm({ title: `Remove ${m.name} from this project?`, text: 'They leave the team. Their volunteer account stays, and they can ask to join again.', yes: 'Remove', danger: true }))) return;
    await run(() => adminApi(`/projects/${projectId}/members/${m.userId}`, { method: 'DELETE' }), 'Removed from the team');
  };
  const add = () => {
    if (!addId) return void setError('Choose a volunteer to add.');
    void run(async () => {
      await adminApi(`/projects/${projectId}/members`, { method: 'POST', body: { userId: Number(addId), role: addRole } });
      setAddId('');
      setAddRole('member');
    }, 'Added to the team');
  };

  const list = members.data?.data ?? [];
  const inTeam = new Set(list.filter((m) => m.status !== 'rejected').map((m) => m.userId));
  const canAdd = (volunteers.data?.data ?? []).filter((v) => !inTeam.has(v.id));

  return (
    <Panel>
      <h2 id="team" className="text-2xl">Team</h2>
      <p className="mb-4 text-muted">
        Volunteers who asked to join, and the people in this project. Only one Coordinator, Secretary and Treasurer per project.
        On the website, a name and photo appear only if the volunteer allowed it; the others are just counted.
      </p>
      {members.loading && <Spinner />}
      {members.error && <Notice kind="error">{members.error}</Notice>}
      {members.data && (list.length === 0 ? <Notice>Nobody has joined yet. Volunteers can ask to join from their profile, or you can add someone below.</Notice> : (
        <ul className="divide-y divide-glass-deep">
          {list.map((m) => (
            <li key={m.userId} className="flex flex-wrap items-start gap-4 py-4">
              {m.hasPhoto
                ? <img src={`/api/admin/volunteers/${m.userId}/photo`} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-full object-cover" />
                : <span aria-hidden="true" className="h-14 w-14 shrink-0 rounded-full bg-glass" />}
              <div className="min-w-0 flex-1">
                <p className="text-lg font-semibold">{m.name} <span className={`ml-1 inline-block rounded-full px-3 py-0.5 align-middle text-sm ${STATUS_CLS[m.status]}`}>{STATUS_LABEL[m.status]}</span></p>
                <p className="text-sm text-muted">{m.city} · {m.photoConsent ? 'Shown on the website' : 'Not shown on the website (no permission)'}</p>
                {m.message && <p className="mt-2 rounded-xl bg-glass px-4 py-2">"{m.message}"</p>}
                {m.status === 'approved' && (
                  <div className="mt-3 max-w-xs">
                    <Field id={`role-${m.userId}`} label="Role in this project">
                      <select id={`role-${m.userId}`} value={m.role} disabled={busy} onChange={(e) => setRole(m, e.target.value as ProjectRole)} className={inputCls}>
                        {Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    </Field>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {m.status === 'requested' && <button className={btn.primary} disabled={busy} onClick={() => decide(m, 'approved')}>Accept</button>}
                {m.status === 'requested' && <button className={btn.quiet} disabled={busy} onClick={() => reject(m)}>Do not accept</button>}
                {m.status === 'rejected' && <button className={btn.quiet} disabled={busy} onClick={() => decide(m, 'approved')}>Accept after all</button>}
                {m.status !== 'requested' && <button className={btn.quiet} disabled={busy} onClick={() => remove(m)}>Remove</button>}
              </div>
            </li>
          ))}
        </ul>
      ))}

      <div className="mt-6 rounded-2xl border border-glass-deep p-5">
        <h3 className="text-lg font-semibold">Add a volunteer</h3>
        <p className="mb-3 text-sm text-muted">For someone who asked you in person. Only approved volunteers can be added.</p>
        {canAdd.length === 0 ? <p className="text-muted">No other approved volunteers to add.</p> : (
          <div className="grid gap-4 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
            <Field id="add-volunteer" label="Volunteer">
              <select id="add-volunteer" value={addId} onChange={(e) => setAddId(e.target.value)} className={inputCls}>
                <option value="">Choose a volunteer</option>
                {canAdd.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.city})</option>)}
              </select>
            </Field>
            <Field id="add-role" label="Role">
              <select id="add-role" value={addRole} onChange={(e) => setAddRole(e.target.value as ProjectRole)} className={inputCls}>
                {Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Field>
            <button className={btn.dark} disabled={busy} onClick={add}>Add to team</button>
          </div>
        )}
      </div>
      {error && <div className="mt-4"><Notice kind="error">{error}</Notice></div>}
      {dialog}
    </Panel>
  );
}
