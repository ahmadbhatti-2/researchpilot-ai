/**
 * The single place that talks to the API.
 *
 * It owns the token pair (localStorage), attaches the bearer header, and refreshes once when an
 * access token has expired. Screens never build URLs or handle 401 themselves.
 */

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(
  /\/$/,
  "",
);

const ACCESS_KEY = "rp.access_token";
const REFRESH_KEY = "rp.refresh_token";

export const AUTH_EXPIRED_EVENT = "rp:auth-expired";

export interface StoredTokens {
  access: string;
  refresh: string;
}

export function readTokens(): StoredTokens | null {
  if (typeof window === "undefined") return null;
  const access = window.localStorage.getItem(ACCESS_KEY);
  const refresh = window.localStorage.getItem(REFRESH_KEY);
  return access && refresh ? { access, refresh } : null;
}

export function storeTokens(access: string, refresh: string): void {
  window.localStorage.setItem(ACCESS_KEY, access);
  window.localStorage.setItem(REFRESH_KEY, refresh);
}

export function clearTokens(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function errorMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback;
  const detail = (body as { detail?: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const first = detail[0] as { msg?: string; loc?: unknown[] } | undefined;
    if (first?.msg) return first.msg;
  }
  return fallback;
}

async function send<T>(
  path: string,
  init: RequestInit = {},
  accessToken?: string | null,
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);

  const response = await fetch(`${API_URL}/api/v1${path}`, { ...init, headers });
  if (response.status === 204) return undefined as T;

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, errorMessage(body, response.statusText));
  }
  return body as T;
}

// Concurrent 401s must not each start a refresh: they all await the same request.
let refreshInFlight: Promise<boolean> | null = null;

async function refreshTokens(): Promise<boolean> {
  const tokens = readTokens();
  if (!tokens) return false;

  refreshInFlight ??= (async () => {
    try {
      const pair = await send<{ access_token: string; refresh_token: string }>("/auth/refresh", {
        method: "POST",
        body: JSON.stringify({ refresh_token: tokens.refresh }),
      });
      storeTokens(pair.access_token, pair.refresh_token);
      return true;
    } catch {
      clearTokens();
      if (typeof window !== "undefined") window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

/** Authenticated request with one transparent retry after a token refresh. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const tokens = readTokens();
  try {
    return await send<T>(path, init, tokens?.access);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && tokens && (await refreshTokens())) {
      return send<T>(path, init, readTokens()?.access);
    }
    throw error;
  }
}

/** Public request (login/register) that must not try to refresh anything. */
export async function publicApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  return send<T>(path, init);
}

/** Fetch the Markdown export as text, then let the caller turn it into a download. */
export async function exportMarkdown(reportId: string): Promise<string> {
  const tokens = readTokens();
  const response = await fetch(`${API_URL}/api/v1/reports/${reportId}/export`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokens?.access ?? ""}`,
    },
    body: JSON.stringify({ format: "markdown" }),
  });
  if (!response.ok) throw new ApiError(response.status, "export failed");
  return response.text();
}
