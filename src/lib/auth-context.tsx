import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Role } from "@/lib/roles";
import {
  getOrganization,
  getUserByRole,
  type Organization,
  type User,
} from "@/data/mockData";

interface AuthContextValue {
  currentUser: User;
  organization: Organization | undefined;
  role: Role;
  setRole: (r: Role) => void;
  isLoading: boolean;
  impersonatedOrg: { id: string; name: string } | null;
  startImpersonation: (org: { id: string; name: string }) => void;
  stopImpersonation: () => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<Role>("OWNER");
  const [isLoading, setIsLoading] = useState(false);
  const [impersonatedOrg, setImpersonatedOrg] = useState<{ id: string; name: string } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setRole = (r: Role) => {
    if (r === role) return;
    setRoleState(r);
    setIsLoading(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setIsLoading(false), 800);
  };

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const currentUser = getUserByRole(role);
    return {
      currentUser,
      organization: getOrganization(currentUser.organization_id),
      role,
      setRole,
      isLoading,
      impersonatedOrg,
      startImpersonation: (org) => setImpersonatedOrg(org),
      stopImpersonation: () => setImpersonatedOrg(null),
      logout: () => {
        setRoleState("OWNER");
        setImpersonatedOrg(null);
      },
    };
  }, [role, isLoading, impersonatedOrg]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

// Backwards-compatible alias for components that only need the role.
export function useRole() {
  const { role, setRole, isLoading } = useAuth();
  return { role, setRole, isLoading };
}
