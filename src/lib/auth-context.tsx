import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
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
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<Role>("OWNER");

  const value = useMemo<AuthContextValue>(() => {
    const currentUser = getUserByRole(role);
    return {
      currentUser,
      organization: getOrganization(currentUser.organization_id),
      role,
      setRole,
    };
  }, [role]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

// Backwards-compatible alias for components that only need the role.
export function useRole() {
  const { role, setRole } = useAuth();
  return { role, setRole };
}
