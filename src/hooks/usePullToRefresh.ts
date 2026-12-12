import { useEffect, useRef, useState } from 'react';

interface PullToRefreshOptions {
  enabled: boolean;
  onRefresh: () => Promise<void> | void;
  threshold?: number;
}

export function usePullToRefresh({
  enabled,
  onRefresh,
  threshold = 72,
}: PullToRefreshOptions) {
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const startYRef = useRef<number | null>(null);
  const pullRef = useRef(0);
  const refreshingRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    if (!enabled) {
      setPullDistance(0);
      return;
    }

    const onTouchStart = (e: TouchEvent) => {
      if (refreshingRef.current || e.touches.length !== 1) return;
      if (window.scrollY > 4) return;
      startYRef.current = e.touches[0].clientY;
      pullRef.current = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (startYRef.current === null || refreshingRef.current) return;
      if (window.scrollY > 4) {
        startYRef.current = null;
        pullRef.current = 0;
        setPullDistance(0);
        return;
      }
      const delta = e.touches[0].clientY - startYRef.current;
      if (delta > 12) {
        const damped = Math.min(110, Math.round((delta - 12) * 0.52));
        pullRef.current = damped;
        setPullDistance(damped);
      } else {
        pullRef.current = 0;
        setPullDistance(0);
      }
    };

    const onTouchEnd = () => {
      if (startYRef.current === null) return;
      startYRef.current = null;

      if (pullRef.current >= threshold && !refreshingRef.current) {
        refreshingRef.current = true;
        setRefreshing(true);
        setPullDistance(56);
        Promise.resolve(onRefreshRef.current())
          .catch(() => undefined)
          .finally(() => {
            window.setTimeout(() => {
              refreshingRef.current = false;
              setRefreshing(false);
              setPullDistance(0);
            }, 320);
          });
      } else {
        pullRef.current = 0;
        setPullDistance(0);
      }
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [enabled, threshold]);

  return { pullDistance, refreshing, readyToRelease: pullDistance >= threshold };
}
