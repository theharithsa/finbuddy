import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { User } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/contexts/ThemeContext';
import { firebaseEnvironment } from '@/lib/firebase-environment';
import { directoryView, type Directory } from '../../../api/shared/profiles';
import { profileRequest } from './client';
import { ProfileMenu, emptyDirectory } from './ProfileMenu';

const SharedWorkspace = lazy(() => import('./SharedWorkspace'));
export function ProfileHub({ user, personal }: { user: User; personal: (menu: ReactNode) => ReactNode }) {
  const key = 'finbuddy-profile/' + firebaseEnvironment + '/' + user.uid;
  const [selected, setSelected] = useState(() => {
    try {
      return localStorage.getItem(key) || 'personal';
    } catch {
      return 'personal';
    }
  });
  const [directory, setDirectory] = useState<Directory>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const selectedRef = useRef(selected);
  const { setProfilePalette } = useTheme();
  const choose = useCallback(
    (value: string) => {
      selectedRef.current = value;
      setSelected(value);
      try {
        localStorage.setItem(key, value);
      } catch {
        /* Apply in this session. */
      }
    },
    [key],
  );
  const refresh = useCallback(async () => {
    const job = ++latest.current;
    try {
      const next = directoryView.parse(await profileRequest(user, '/profiles'));
      if (job === latest.current) {
        setDirectory(next);
        setFailed(false);
        if (
          selectedRef.current !== 'personal' &&
          !next.profiles.some((profile) => profile.id === selectedRef.current)
        )
          choose('personal');
      }
    } catch (e) {
      if (job === latest.current) setFailed(true);
      throw e;
    }
  }, [user, choose]);
  useEffect(() => {
    const reload = () => {
      if (!document.hidden) void refresh().catch(() => undefined);
    };
    void refresh().catch(() => undefined);
    const timer = window.setInterval(reload, selected === 'personal' ? 60000 : 15000);
    window.addEventListener('focus', reload);
    document.addEventListener('visibilitychange', reload);
    return () => {
      latest.current++;
      window.clearInterval(timer);
      window.removeEventListener('focus', reload);
      document.removeEventListener('visibilitychange', reload);
    };
  }, [refresh, selected]);
  const active = directory?.profiles.find((p) => p.id === selected);
  useLayoutEffect(() => {
    setProfilePalette(active?.color);
    return () => setProfilePalette(undefined);
  }, [active?.color, setProfilePalette]);
  function switchProfile(id: string) {
    if (
      selected !== id &&
      document.querySelector('.m3-expense-form') &&
      !window.confirm('Discard this expense draft and switch profiles?')
    )
      return;
    choose(id);
    if (location.pathname === '/finvision') history.replaceState(null, '', '/app');
  }
  const menu = (
    <ProfileMenu
      user={user}
      active={active}
      directory={directory ?? emptyDirectory}
      choose={switchProfile}
      refresh={refresh}
      unavailable={failed}
    />
  );
  if (selected === 'personal') return personal(menu);
  if (!active)
    return (
      <section className="m3-empty" role="status">
        <p>{failed ? 'Couldn’t open this profile.' : 'Opening your profile…'}</p>
        {failed && (
          <>
            <Button onClick={() => void refresh().catch(() => undefined)}>Retry</Button>
            <Button variant="outline" onClick={() => choose('personal')}>
              Open Personal
            </Button>
          </>
        )}
      </section>
    );
  return (
    <Suspense fallback={<p role="status">Opening profile…</p>}>
      <SharedWorkspace
        key={[active.id, active.role, ...active.tools].join('/')}
        user={user}
        profile={active}
        menu={menu}
        refreshAccess={refresh}
      />
    </Suspense>
  );
}
