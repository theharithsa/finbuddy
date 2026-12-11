import { useEffect, useRef, useState, type FormEvent } from 'react';
import { sendEmailVerification, type User } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { AccountAvatar } from '@/features/account/AccountAvatar';
import { Check, ChevronDown, Plus, Users } from '@/components/brand/Icons';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { palettes } from '@/lib/appearance';
import {
  directoryView,
  toolLabels,
  profileColors,
  profileLimit,
  profileView,
  type Directory,
  type Profile,
} from '../../../api/shared/profiles';
import { profilePath, profileRequest } from './client';
import { TeamSettings } from './TeamSettings';
import './profiles.css';

export function readInvite() {
  return new URLSearchParams(location.hash.slice(1)).get('invite');
}
type Panel = 'add' | 'manage' | 'inbox' | null;
interface Props {
  user: User;
  active?: Profile;
  directory: Directory;
  choose: (id: string) => void;
  refresh: () => Promise<void>;
  unavailable: boolean;
}
export function ProfileMenu({ user, active, directory, choose, refresh, unavailable }: Props) {
  const [panel, setPanel] = useState<Panel>(() => (readInvite() ? 'inbox' : null));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [draftId, setDraftId] = useState(() => crypto.randomUUID());
  const lock = useRef(false);
  const count = 1 + directory.profiles.length;
  const photo =
    user.providerData.find((p) => p.providerId === 'google.com')?.photoURL || user.photoURL || undefined;
  const name = active?.name ?? 'Personal';
  const open = (next: Panel) => {
    if (!next && readInvite()) history.replaceState(history.state, '', location.pathname + location.search);
    setMessage('');
    setPanel(next);
    if (next === 'add') setDraftId(crypto.randomUUID());
    if (next === 'inbox') void refresh().catch(() => undefined);
  };
  useEffect(() => {
    const onHash = () => {
      if (readInvite()) {
        setPanel('inbox');
        void refresh().catch(() => undefined);
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [refresh]);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const fields = {
      name: String(data.get('name') ?? '').trim(),
      kind: data.get('kind'),
      color: data.get('color'),
    };
    void run(async () => {
      const result = profileView.parse(
        await profileRequest(user, active && panel === 'manage' ? profilePath(active.id) : '/profiles', {
          method: panel === 'add' ? 'POST' : 'PATCH',
          payload: panel === 'add' ? { ...fields, id: draftId } : fields,
        }),
      );
      await refresh();
      choose(result.id);
      open(null);
    });
  }
  function accept(id: string) {
    void run(async () => {
      const result = profileView.parse(
        await profileRequest(user, '/profiles/invitations/' + encodeURIComponent(id) + '/accept', {
          method: 'POST',
        }),
      );
      history.replaceState(history.state, '', location.pathname + location.search);
      await refresh();
      choose(result.id);
      open(null);
    });
  }
  const pending = directory.invitations;
  const linked = readInvite();
  const activeOwner = active?.role === 'owner';
  return (
    <>
      <DropdownMenu
        onOpenChange={(opened) => {
          if (opened) void refresh().catch(() => undefined);
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="profile-trigger"
            aria-label={'Switch profile, current profile ' + name}
          >
            <AccountAvatar name={user.displayName || 'Account'} photoUrl={photo} />
            <span>{name}</span>
            <ChevronDown size={14} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="profile-menu">
          <p className="profile-counter">
            Profiles · {count} of {profileLimit}
          </p>
          <DropdownMenuItem onSelect={() => choose('personal')}>
            Personal {!active && <Check size={16} />}
          </DropdownMenuItem>
          {directory.profiles.map((profile) => (
            <DropdownMenuItem key={profile.id} onSelect={() => choose(profile.id)}>
              <span className="profile-dot" style={{ background: palettes[profile.color].swatch }} />
              {profile.name}
              {profile.id === active?.id && <Check size={16} />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onSelect={() => open('add')} disabled={count >= profileLimit}>
            <Plus size={16} />
            Add profile
          </DropdownMenuItem>
          {active && (
            <DropdownMenuItem onSelect={() => open('manage')}>
              <Users size={16} />
              Manage profile
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => open('inbox')}>
            Invitations{pending.length ? ' (' + pending.length + ')' : ''} &amp; archive
          </DropdownMenuItem>
          {unavailable && <p role="status">Profile list couldn’t refresh.</p>}
        </DropdownMenuContent>
      </DropdownMenu>
      {panel && (
        <Dialog
          open
          onOpenChange={(value) => {
            if (!value && !busy) open(null);
          }}
        >
          <DialogContent className="m3-expense-dialog profile-dialog">
            <DialogHeader>
              <DialogTitle>
                {panel === 'add'
                  ? 'Add profile'
                  : panel === 'manage'
                    ? 'Manage ' + name
                    : 'Profile invitations and archive'}
              </DialogTitle>
              <DialogDescription>
                {panel === 'add'
                  ? 'Start with an empty set of books.'
                  : panel === 'manage'
                    ? 'Choose who can see and update these finances.'
                    : 'Accept invitations with the email address they were sent to.'}
              </DialogDescription>
            </DialogHeader>
            {(panel === 'add' || (panel === 'manage' && activeOwner)) && (
              <form onSubmit={save} className="money-form">
                <label className="m3-field">
                  <span>Profile name</span>
                  <input
                    name="name"
                    required
                    maxLength={60}
                    defaultValue={panel === 'manage' ? name : ''}
                    placeholder="e.g. Family or Studio"
                  />
                </label>
                <label className="m3-field">
                  <span>Profile type</span>
                  <select name="kind" defaultValue={panel === 'manage' ? active?.kind : 'Household'}>
                    <option>Household</option>
                    <option>Business</option>
                  </select>
                </label>
                <label className="m3-field">
                  <span>Profile colour</span>
                  <select name="color" defaultValue={panel === 'manage' ? active?.color : 'ocean'}>
                    {profileColors.map((c) => (
                      <option key={c} value={c}>
                        {palettes[c].name}
                      </option>
                    ))}
                  </select>
                </label>
                <Button disabled={busy} type="submit">
                  {panel === 'add' ? 'Create profile' : 'Save profile'}
                </Button>
              </form>
            )}
            {panel === 'manage' && active && (
              <TeamSettings
                user={user}
                profile={active}
                onExit={() => {
                  choose('personal');
                  open(null);
                  void refresh().catch(() => undefined);
                }}
              />
            )}
            {panel === 'inbox' && (
              <div className="profile-stack">
                {!user.emailVerified && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await sendEmailVerification(user);
                        setMessage('Check your email, then sign in again to accept.');
                      })
                    }
                  >
                    Verify my email
                  </Button>
                )}
                {pending.map((inv) => (
                  <div key={inv.id} className="m3-panel">
                    <strong>{inv.profileName}</strong>
                    <p>
                      {inv.role === 'viewer' ? 'Can view' : 'Can edit'} ·{' '}
                      {inv.tools.map((t) => toolLabels[t]).join(', ')}
                    </p>
                    <Button disabled={busy} onClick={() => accept(inv.id)}>
                      Accept invitation
                    </Button>
                  </div>
                ))}
                {!pending.length && (
                  <p>
                    {linked
                      ? 'This invitation needs the matching verified email and a current invitation.'
                      : 'You have no pending invitations.'}
                  </p>
                )}
                {directory.archived.map((p) => (
                  <div key={p.id}>
                    <strong>{p.name}</strong>{' '}
                    <Button
                      variant="outline"
                      disabled={busy || count >= profileLimit}
                      onClick={() =>
                        void run(async () => {
                          await profileRequest(user, profilePath(p.id), {
                            method: 'PATCH',
                            payload: { archived: false },
                          });
                          await refresh();
                          choose(p.id);
                          open(null);
                        })
                      }
                    >
                      Restore privately
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {message && <p role="status">{message}</p>}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
export const emptyDirectory = directoryView.parse({ profiles: [], archived: [], invitations: [] });
