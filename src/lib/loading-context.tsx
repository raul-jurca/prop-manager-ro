import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";

interface LoadingContextValue {
  isPageLoading: boolean;
  pathname: string;
  /** Trigger a fake loading state for `ms` (default 600ms). */
  simulateLoading: (ms?: number) => void;
}

const LoadingContext = createContext<LoadingContextValue | null>(null);

const PAGE_DELAY_MS = 600;

export function LoadingProvider({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [isPageLoading, setIsPageLoading] = useState(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstRender = useRef(true);

  const simulateLoading = (ms = PAGE_DELAY_MS) => {
    setIsPageLoading(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setIsPageLoading(false), ms);
  };

  // Trigger loading on every pathname change (including initial mount).
  useEffect(() => {
    simulateLoading(PAGE_DELAY_MS);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Avoid unused warning
  void firstRender;

  return (
    <LoadingContext.Provider value={{ isPageLoading, pathname, simulateLoading }}>
      {children}
    </LoadingContext.Provider>
  );
}

export function useLoading() {
  const ctx = useContext(LoadingContext);
  if (!ctx) throw new Error("useLoading must be used inside LoadingProvider");
  return ctx;
}
