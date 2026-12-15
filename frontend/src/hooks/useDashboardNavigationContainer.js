import { useEffect, useState } from 'react';

export default function useDashboardNavigationContainer() {
  const [navigationContainer, setNavigationContainer] = useState(null);

  useEffect(() => {
    let active = true;
    const updateNavigationContainer = () => {
      if (!active) return;
      const nextContainer = document.querySelector('aside nav');
      setNavigationContainer((currentContainer) => (
        currentContainer === nextContainer ? currentContainer : nextContainer
      ));
    };

    updateNavigationContainer();
    const observer = new MutationObserver(updateNavigationContainer);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      active = false;
      observer.disconnect();
    };
  }, []);

  return navigationContainer;
}
