import { useCallback, useState } from 'react';

export function useCampaignPortalTarget(className?: string) {
  const [target] = useState(() => {
    const element = document.createElement('div');
    if (className) element.className = className;
    return element;
  });
  const attach = useCallback((host: HTMLElement | null) => {
    if (host && target.parentNode !== host) host.appendChild(target);
  }, [target]);
  return { target, attach };
}
