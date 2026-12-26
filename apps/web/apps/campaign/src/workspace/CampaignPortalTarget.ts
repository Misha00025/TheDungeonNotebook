import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

export function useCampaignPortalTarget(
  className?: string,
  preserveScroll = false,
  scrollTarget?: RefObject<HTMLElement | null>,
) {
  const [target] = useState(() => {
    const element = document.createElement('div');
    if (className) element.className = className;
    return element;
  });
  const savedScroll = useRef<{ top: number; left: number } | null>(null);
  const attach = useCallback((host: HTMLElement | null) => {
    if (!host) {
      const scrollElement = scrollTarget?.current ?? target;
      if (preserveScroll && target.parentNode) savedScroll.current = { top: scrollElement.scrollTop, left: scrollElement.scrollLeft };
      return;
    }
    if (target.parentNode !== host) host.appendChild(target);
  }, [preserveScroll, scrollTarget, target]);
  useLayoutEffect(() => {
    if (target.parentNode && savedScroll.current) {
      const scrollElement = scrollTarget?.current ?? target;
      scrollElement.scrollTop = savedScroll.current.top;
      scrollElement.scrollLeft = savedScroll.current.left;
      savedScroll.current = null;
    }
  });
  return { target, attach };
}

export function useCampaignHostFocus({
  active,
  mobile,
  desktopHost,
  mobileHost,
  getContent,
  mobileFallback,
  desktopFallback,
}: {
  active: boolean;
  mobile: boolean;
  desktopHost: RefObject<HTMLElement | null>;
  mobileHost: RefObject<HTMLElement | null>;
  getContent: () => HTMLElement | null;
  mobileFallback?: RefObject<HTMLElement | null>;
  desktopFallback?: RefObject<HTMLElement | null>;
}) {
  const remembered = useRef<HTMLElement | null>(null);
  const ownedFocus = useRef(false);
  const previousMobile = useRef(mobile);

  useLayoutEffect(() => {
    if (!active) return;
    const rememberFocus = (event: FocusEvent) => {
      if (!(event.target instanceof HTMLElement)) return;
      const host = mobile ? mobileHost.current : desktopHost.current;
      const mobileDialog = mobileHost.current?.closest('dialog');
      if (host?.contains(event.target) || (mobile && mobileDialog?.contains(event.target))) {
        ownedFocus.current = true;
        remembered.current = event.target;
      } else {
        ownedFocus.current = false;
        remembered.current = null;
      }
    };
    document.addEventListener('focusin', rememberFocus);
    return () => document.removeEventListener('focusin', rememberFocus);
  }, [active, desktopHost, mobile, mobileHost]);

  useLayoutEffect(() => {
    if (previousMobile.current === mobile) return;
    previousMobile.current = mobile;
    if (!active || !ownedFocus.current) return;
    if (remembered.current?.isConnected) {
      remembered.current.focus({ preventScroll: true });
    } else {
      const fallback = mobile ? mobileFallback?.current : desktopFallback?.current;
      (fallback ?? getContent())?.focus({ preventScroll: true });
    }
  }, [active, desktopFallback, getContent, mobile, mobileFallback]);
}
