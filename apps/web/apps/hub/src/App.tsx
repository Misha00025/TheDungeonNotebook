import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import type { Location } from 'react-router-dom';
import { AuthProvider, ThemeProvider, SidebarProvider, useAuth, useSidebar, GlobalSidebar, names, Notification } from '@tdn/shared';
import { useProfile } from '@tdn/shared/auth/useProfile';
import type { AuthContextType, HubNavigationGuard, HubRemoteProps } from '@tdn/shared';
import { hubNavItems } from './navigation';
import { getConfig } from '@tdn/shared/config';
import RemoteBoundary from './remote/RemoteBoundary';
import Login from './pages/Login';
import styles from './App.module.css';

const ProfileGate: React.FC<{ auth: AuthContextType; campaignHeaderTarget: HTMLElement | null; mobileChromeTargets: NonNullable<HubRemoteProps['mobileChromeTargets']> }> = ({ auth, campaignHeaderTarget, mobileChromeTargets }) => {
  const { loading, error, profileNotFound, fetchProfile } = useProfile(true);
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const [accepted, setAccepted] = useState(location);
  const acceptedRef = useRef(accepted);
  acceptedRef.current = accepted;
  const locationRef = useRef(location);
  locationRef.current = location;
  const guardRef = useRef<HubNavigationGuard | null>(null);
  const pendingRef = useRef<{ token: object; target: Location; accepted: Location; userId: number | null } | undefined>(undefined);
  const bypassRef = useRef<string | null>(null);
  const onNavigationGuardChange = useCallback((guard: HubNavigationGuard | null) => {
    guardRef.current = guard;
    if (!guard) pendingRef.current = undefined;
  }, []);
  useLayoutEffect(() => {
    const address = (value: Location) => `${value.pathname}${value.search}${value.hash}`;
    const currentAddress = address(location);
    const acceptedLocation = acceptedRef.current;
    const acceptedAddress = address(acceptedLocation);
    const pending = pendingRef.current;
    if (pending) {
      if (pending.target.key === location.key) return;
      pendingRef.current = undefined;
    }
    if (bypassRef.current === currentAddress) {
      bypassRef.current = null;
      acceptedRef.current = location;
      setAccepted(location);
      return;
    }
    if (currentAddress === acceptedAddress) {
      if (location.key !== acceptedLocation.key) {
        acceptedRef.current = location;
        setAccepted(location);
      }
      return;
    }
    if (navigationType !== 'POP') {
      acceptedRef.current = location;
      setAccepted(location);
      return;
    }
    const guard = guardRef.current;
    if (!guard?.shouldBlock()) {
      acceptedRef.current = location;
      setAccepted(location);
      return;
    }
    const target = location;
    const acceptedAtRequest = acceptedRef.current;
    const token = {};
    pendingRef.current = { token, target, accepted: acceptedAtRequest, userId: auth.userId };
    guard.request(() => {
      const currentPending = pendingRef.current;
      if (currentPending?.token !== token
        || locationRef.current.key !== target.key
        || acceptedRef.current.key !== acceptedAtRequest.key
        || auth.userId !== currentPending.userId) return;
      pendingRef.current = undefined;
      acceptedRef.current = target;
      setAccepted(target);
    }, () => {
      const currentPending = pendingRef.current;
      if (currentPending?.token !== token
        || locationRef.current.key !== target.key
        || acceptedRef.current.key !== acceptedAtRequest.key
        || auth.userId !== currentPending.userId) return;
      pendingRef.current = undefined;
      const rollbackAddress = address(acceptedAtRequest);
      bypassRef.current = rollbackAddress;
      navigate(rollbackAddress, { replace: true });
    });
  }, [auth.userId, location, navigate, navigationType]);
  if (loading) return <div>Загрузка профиля…</div>;
  if (error) return <><Notification kind="error" eventKey={error}>Не удалось загрузить профиль. Попробуйте ещё раз.</Notification><button onClick={() => void fetchProfile()}>Повторить</button></>;
  if (profileNotFound) return <RemoteBoundary name="campaign" module="CompleteProfile" auth={auth} onCompleted={fetchProfile} />;
  return (
    <Routes location={accepted}>
      <Route path="/groups/*" element={<RemoteBoundary name="campaign" module="App" auth={auth} onNavigationGuardChange={onNavigationGuardChange} campaignHeaderTarget={campaignHeaderTarget} mobileChromeTargets={mobileChromeTargets} />} />
      <Route path="/profile/*" element={<RemoteBoundary name="profile" module="App" auth={auth} />} />
      <Route path="/settings" element={<SettingsPlaceholder />} />
      <Route path="/complete-registration" element={<Navigate to="/profile" replace />} />
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route path="/" element={<RemoteBoundary name="campaign" module="Home" auth={auth} onNavigationGuardChange={onNavigationGuardChange} />} />
      <Route path="*" element={<RemoteBoundary name="campaign" module="Home" auth={auth} onNavigationGuardChange={onNavigationGuardChange} />} />
    </Routes>
  );
};

const AppContent: React.FC = () => {
  const auth = useAuth();
  const { close: closeMenu } = useSidebar();
  const location = useLocation();
  const [campaignHeaderTarget, setCampaignHeaderTarget] = useState<HTMLDivElement | null>(null);
  const [mobileHeadingTarget, setMobileHeadingTarget] = useState<HTMLDivElement | null>(null);
  const [mobileMenuTarget, setMobileMenuTarget] = useState<HTMLDivElement | null>(null);
  const mobileChromeTargets = { heading: mobileHeadingTarget, menu: mobileMenuTarget, closeMenu };
  const campaignWorkspace = /^\/groups\/[^/]+(?:\/|$)/.test(location.pathname);
  if (auth.status === 'loading') return <div>Загрузка…</div>;
  if (auth.status === 'error') return <><Notification kind="error" eventKey={auth.error}>Не удалось проверить сессию. Попробуйте ещё раз.</Notification><button onClick={() => void auth.refreshSession()}>Повторить</button></>;
  if (auth.status === 'anonymous') return <Login />;
  return (
    <div className={campaignWorkspace ? styles.campaignShell : undefined}>
      <GlobalSidebar
        navItems={hubNavItems}
        brand={names.title}
        variant="header"
        flow={campaignWorkspace}
        context={<div ref={setCampaignHeaderTarget} />}
        mobileHeadingRef={setMobileHeadingTarget}
        mobileMenuRef={setMobileMenuTarget}
      />
      <main className={`${styles.appContent} app-content ${campaignWorkspace ? styles.campaignContent : ''}`}>
        {auth.error && <Notification kind="error" eventKey={auth.error}>Не удалось выполнить действие с сессией. Попробуйте ещё раз.</Notification>}
        <ProfileGate key={String(auth.userId)} auth={auth} campaignHeaderTarget={campaignHeaderTarget} mobileChromeTargets={mobileChromeTargets} />
      </main>
    </div>
  );
};

const SettingsPlaceholder: React.FC = () => (
  <div>
    <h2>Настройки</h2>
    <p>Раздел настроек (владелец настроек темы — хаб).</p>
  </div>
);

const App: React.FC = () => (
  <AuthProvider>
    <ThemeProvider>
      <SidebarProvider>
        <Router basename={getConfig().BASE_PATH || '/'}>
          <AppContent />
        </Router>
      </SidebarProvider>
    </ThemeProvider>
  </AuthProvider>
);

export default App;
