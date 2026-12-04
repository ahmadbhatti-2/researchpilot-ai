"use client";

/**
 * Session state for the whole client app.
 *
 * Tokens live in localStorage, the profile comes from `GET /users/me` on boot, and any 401 that
 * survives a refresh drops the user back to signed-out. Pages only read `status` and `user`.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";

import { AUTH_EXPIRED_EVENT, clearTokens, readTokens, storeTokens } from "@/lib/api/client";
import { authApi, usersApi } from "@/lib/api/endpoints";
import type { UserMe } from "@/lib/api/types";

type SessionStatus = "loading" | "authenticated" | "guest";

interface SessionValue {
  user: UserMe | null;
  status: SessionStatus;
  login: (email: string, password: string) => Promise<void>;
  register: (input: { email: string; password: string; display_name: string }) => Promise<void>;
  logout: () => void;
  reload: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserMe | null>(null);
  const [status, setStatus] = useState<SessionStatus>("loading");

  const logout = useCallback(() => {
    clearTokens();
    setUser(null);
    setStatus("guest");
    queryClient.clear();
  }, [queryClient]);

  const loadProfile = useCallback(async () => {
    if (!readTokens()) {
      setUser(null);
      setStatus("guest");
      return;
    }
    try {
      setUser(await usersApi.me());
      setStatus("authenticated");
    } catch {
      // A failed refresh already cleared the tokens and fired the expiry event.
      if (!readTokens()) logout();
    }
  }, [logout]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    window.addEventListener(AUTH_EXPIRED_EVENT, logout);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, logout);
  }, [logout]);

  const login = useCallback(
    async (email: string, password: string) => {
      const pair = await authApi.login({ email, password });
      storeTokens(pair.access_token, pair.refresh_token);
      setUser(await usersApi.me());
      setStatus("authenticated");
    },
    [],
  );

  const register = useCallback(
    async (input: { email: string; password: string; display_name: string }) => {
      const pair = await authApi.register(input);
      storeTokens(pair.access_token, pair.refresh_token);
      setUser(await usersApi.me());
      setStatus("authenticated");
    },
    [],
  );

  const value = useMemo<SessionValue>(
    () => ({ user, status, login, register, logout, reload: loadProfile }),
    [user, status, login, register, logout, loadProfile],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionProvider>");
  return value;
}

/** The workspace every request is scoped to. Registration creates exactly one. */
export function useWorkspaceId(): string | null {
  const { user } = useSession();
  return user?.workspaces[0]?.id ?? null;
}
