import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  grantInput,
  inviteView,
  profileTools,
  teamView,
  toolLabels,
  type Grant,
  type Profile,
} from '../../../api/shared/profiles';
import { profilePath, profileRequest } from './client';

type Team = z.infer<typeof teamView>;
function GrantFields({ initial }: { initial?: Grant }) {
  return (
    <>
      <fieldset className="profile-tools">
        <legend>Tools to share</legend>
        {profileTools.map((tool) => (
          <label key={tool}>
            <input
              type="checkbox"
              name="tools"
              value={tool}
              defaultChecked={initial ? initial.tools.includes(tool) : tool === 'expenses'}
            />
            {toolLabels[tool]}
          </label>
        ))}
      </fieldset>
      <label className="m3-field">
        <span>Permission</span>
        <select name="role" defaultValue={initial?.role ?? 'editor'}>
          <option value="editor">Can edit</option>
          <option value="viewer">Can view</option>
        </select>
      </label>
    </>
  );
}
function formGrant(data: FormData) {
  const result = grantInput.safeParse({ role: data.get('role'), tools: data.getAll('tools') });
  if (!result.success) throw new Error('Select at least one tool to share.');
  return result.data;
}
export function TeamSettings({
  user,
  profile,
  onExit,
}: {
  user: User;
  profile: Profile;
  onExit: () => void;
}) {
  const [team, setTeam] = useState<Team>();
  const [error, setError] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const lock = useRef(false);
  const path = profilePath(profile.id);
  const owner = profile.role === 'owner';
  useEffect(() => {
    if (!owner) return;
    const abort = new AbortController();
    void profileRequest(user, path + '/members', { signal: abort.signal })
      .then((data) => {
        if (!abort.signal.aborted) setTeam(teamView.parse(data));
      })
      .catch(() => {
        if (!abort.signal.aborted) setError('Couldn’t load members. Reopen Manage profile to retry.');
      });
    return () => abort.abort();
  }, [user, path, owner, revision]);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      setRevision((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function grant(event: FormEvent<HTMLFormElement>, uid?: string) {
    event.preventDefault();
    const form = event.currentTarget,
      data = new FormData(form);
    void run(async () => {
      const permissions = formGrant(data);
      if (uid)
        await profileRequest(user, path + '/members/' + encodeURIComponent(uid), {
          method: 'PATCH',
          payload: permissions,
        });
      else {
        const invite = inviteView.parse(
          await profileRequest(user, path + '/invitations', {
            method: 'POST',
            payload: { ...permissions, email: String(data.get('email')).trim() },
          }),
        );
        setLink(new URL('/app#invite=' + invite.id, location.origin).href);
        form.reset();
      }
    });
  }
  return (
    <section className="profile-stack">
      {owner && (
        <>
          <h3>Invite someone</h3>
          <form className="money-form" onSubmit={(e) => grant(e)}>
            <label className="m3-field">
              <span>Their email address</span>
              <input type="email" name="email" required autoComplete="off" />
            </label>
            <GrantFields />
            <Button type="submit" disabled={busy}>
              Create invitation
            </Button>
          </form>
          {link && (
            <div className="profile-stack">
              <label className="m3-field">
                <span>Private invitation link · valid for 7 days</span>
                <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
              </label>
              <Button
                variant="outline"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(link)
                    .then(() => setError('Invitation link copied.'))
                    .catch(() => setError('Select and copy the link above.'))
                }
              >
                Copy invitation link
              </Button>
            </div>
          )}
          {team?.pending.map((i) => (
            <div className="profile-person" key={i.id}>
              <span>{i.email} · Pending</span>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await profileRequest(user, path + '/invitations/' + i.id, { method: 'DELETE' });
                    setLink('');
                  })
                }
              >
                Cancel invitation
              </Button>
            </div>
          ))}
          {team?.members.map((member) => (
            <details key={member.uid}>
              <summary>
                {member.name} · {member.role === 'viewer' ? 'Can view' : 'Can edit'}
              </summary>
              <form className="money-form" onSubmit={(e) => grant(e, member.uid)}>
                <GrantFields initial={member} />
                <Button type="submit" disabled={busy}>
                  Save permissions
                </Button>
              </form>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Remove ' + member.name + ' from this profile?'))
                    void run(async () => {
                      await profileRequest(user, path + '/members/' + encodeURIComponent(member.uid), {
                        method: 'DELETE',
                      });
                    });
                }}
              >
                Remove member
              </Button>
            </details>
          ))}
        </>
      )}
      <Button
        variant="outline"
        disabled={busy}
        onClick={() => {
          if (
            !window.confirm(
              owner
                ? 'Archive this profile and end member access? You can restore it privately later.'
                : 'Leave this shared profile?',
            )
          )
            return;
          void run(async () => {
            await profileRequest(
              user,
              owner ? path : path + '/members/' + encodeURIComponent(user.uid),
              owner ? { method: 'PATCH', payload: { archived: true } } : { method: 'DELETE' },
            );
            onExit();
          });
        }}
      >
        {owner ? 'Archive profile' : 'Leave profile'}
      </Button>
      {error && <p role="status">{error}</p>}
    </section>
  );
}
