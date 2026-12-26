import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import {
  apiRequest,
  getStoredActiveOrgId,
  getStoredToken,
  setStoredActiveOrgId,
  setStoredToken,
} from "../services/api";
import type { AuthResponse, UserOrgMembershipSummary, UserProfile } from "../types";

interface AuthConfig {
  auth_provider: "local" | "supabase";
  supabase_url?: string | null;
  supabase_anon_key?: string | null;
  google_oauth_enabled?: boolean;
}

export interface LoginResult {
  user: UserProfile;
  authorizedOrganizationId: string | null;
  requiresOnboarding: boolean;
}

export interface OAuthCallbackParams {
  code: string | null;
  oauthState: string | null;
  urlOrgType: string | null;
  errorCode: string | null;
  errorDescription: string | null;
}

export interface OAuthCallbackResult extends LoginResult {
  orgTypeCode: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  authProvider: "local" | "supabase";
  googleOAuthEnabled: boolean;
  activeOrgId: string | null;
  activeMembership: UserOrgMembershipSummary | null;
  setActiveOrgId: (orgId: string | null) => Promise<void>;
  hasOrgPermission: (permKey: string) => boolean;
  login: (email: string, password: string, orgTypeCode?: string) => Promise<LoginResult>;
  loginWithGoogle: (orgTypeCode?: string) => Promise<void>;
  completeGoogleCallback: (params: OAuthCallbackParams) => Promise<OAuthCallbackResult>;
  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    role: "owner" | "tenant" | "user" | "member";
    phone?: string;
    district?: string;
    state?: string;
  }) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
  requestPasswordReset: (email: string) => Promise<{ message: string; dev_reset_token?: string }>;
  completePasswordReset: (token: string, newPassword: string) => Promise<{ message: string }>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

let supabaseClient: SupabaseClient | null = null;
const OAUTH_CONTEXT_STORAGE_KEY = "watercare_oauth_context";
const PENDING_ORG_TYPE_STORAGE_KEY = "watercare_pending_org_type";
const OAUTH_STATE_TTL_MS = 15 * 60 * 1000;

interface StoredOAuthContext {
  nonce: string;
  orgType: string;
  createdAt: number;
}

function createOAuthNonce(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function saveOAuthContext(orgType: string): string {
  const nonce = createOAuthNonce();
  const payload: StoredOAuthContext = {
    nonce,
    orgType,
    createdAt: Date.now(),
  };
  sessionStorage.setItem(OAUTH_CONTEXT_STORAGE_KEY, JSON.stringify(payload));
  if (orgType) {
    sessionStorage.setItem(PENDING_ORG_TYPE_STORAGE_KEY, orgType);
  } else {
    sessionStorage.removeItem(PENDING_ORG_TYPE_STORAGE_KEY);
  }
  return nonce;
}

function readOAuthContext(): StoredOAuthContext | null {
  try {
    const raw = sessionStorage.getItem(OAUTH_CONTEXT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredOAuthContext;
    if (!parsed || typeof parsed.nonce !== "string" || typeof parsed.createdAt !== "number") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function clearOAuthContext(): void {
  try {
    sessionStorage.removeItem(OAUTH_CONTEXT_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function decodeTokenOrgId(token: string | null): string | null {
  if (!token) return null;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(base64));
    return typeof json?.org_id === "string" ? json.org_id : null;
  } catch {
    return null;
  }
}

function resolveInitialActiveOrgId(profile: UserProfile | null, preferredOrgId?: string | null): string | null {
  if (preferredOrgId !== undefined) {
    return preferredOrgId;
  }
  const memberships = profile?.memberships || [];
  if (memberships.length === 0) return null;
  const tokenOrgId = decodeTokenOrgId(getStoredToken());
  if (
    tokenOrgId &&
    memberships.some(
      (m) =>
        m.organization_id === tokenOrgId &&
        m.membership_status === "ACTIVE" &&
        (m.organization_status === "ACTIVE" || m.organization_status === "PENDING_APPROVAL")
    )
  ) {
    return tokenOrgId;
  }
  const stored = getStoredActiveOrgId();
  if (
    stored &&
    memberships.some(
      (m) =>
        m.organization_id === stored &&
        m.membership_status === "ACTIVE" &&
        m.organization_status === "ACTIVE"
    )
  ) {
    return stored;
  }
  const activeOrg = memberships.find((m) => m.organization_status === "ACTIVE" && m.membership_status === "ACTIVE");
  return activeOrg ? activeOrg.organization_id : null;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authProvider, setAuthProvider] = useState<"local" | "supabase">("local");
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState(false);
  const [activeOrgId, setActiveOrgIdState] = useState<string | null>(() => getStoredActiveOrgId());

  const applyProfile = useCallback((profile: UserProfile | null, preferredOrgId?: string | null) => {
    setUser(profile);
    if (!profile) {
      setStoredActiveOrgId(null);
      setActiveOrgIdState(null);
      return;
    }
    const nextOrgId = resolveInitialActiveOrgId(profile, preferredOrgId);
    setStoredActiveOrgId(nextOrgId);
    setActiveOrgIdState(nextOrgId);
  }, []);

  const setActiveOrgId = useCallback(
    async (orgId: string | null) => {
      if (!orgId) {
        setStoredActiveOrgId(null);
        setActiveOrgIdState(null);
        await queryClient.invalidateQueries();
        return;
      }
      const res = await apiRequest<AuthResponse>("/api/auth/switch-organization", {
        method: "POST",
        body: JSON.stringify({ organization_id: orgId }),
      });
      if (res.access_token) {
        setStoredToken(res.access_token);
      }
      applyProfile(res.user, res.authorized_organization_id ?? orgId);
      await queryClient.invalidateQueries();
    },
    [applyProfile, queryClient]
  );

  const ensureSupabaseClient = useCallback(async (): Promise<{
    client: SupabaseClient | null;
    provider: "local" | "supabase";
  }> => {
    const cfg = await apiRequest<AuthConfig>("/api/auth/config", {}, false);
    setAuthProvider(cfg.auth_provider);
    const supabaseUrl = cfg.supabase_url || import.meta.env.VITE_SUPABASE_URL || "";
    const supabaseAnonKey = cfg.supabase_anon_key || import.meta.env.VITE_SUPABASE_ANON_KEY || "";
    if (cfg.auth_provider === "supabase" && supabaseUrl && supabaseAnonKey) {
      if (!supabaseClient) {
        supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
          auth: {
            flowType: "pkce",
            detectSessionInUrl: true,
            persistSession: true,
          },
        });
      }
      setGoogleOAuthEnabled(true);
      return { client: supabaseClient, provider: cfg.auth_provider };
    }
    setGoogleOAuthEnabled(Boolean(cfg.google_oauth_enabled));
    return { client: null, provider: cfg.auth_provider };
  }, []);

  const loadSession = useCallback(async () => {
    setLoading(true);
    try {
      const { client, provider } = await ensureSupabaseClient();
      if (window.location.pathname === "/auth/callback") {
        setLoading(false);
        return;
      }

      if (getStoredToken()) {
        try {
          const profile = await apiRequest<UserProfile>("/api/auth/me");
          applyProfile(profile);
          return;
        } catch {
          // Backend token may have expired; attempt re-validation if Supabase session is active
          setStoredToken(null);
        }
      }

      if (provider === "supabase" && client) {
        const { data } = await client.auth.getSession();
        if (data.session?.access_token) {
          setStoredToken(data.session.access_token);
          const storedOrgId = getStoredActiveOrgId();
          const validation = await apiRequest<AuthResponse>("/api/auth/validate-organization", {
            method: "POST",
            body: JSON.stringify(storedOrgId ? { organization_id: storedOrgId } : {}),
          });
          setStoredToken(validation.access_token);
          applyProfile(validation.user, validation.authorized_organization_id ?? undefined);
          return;
        }
      }

      applyProfile(null);
    } catch {
      if (supabaseClient) {
        await supabaseClient.auth.signOut().catch(() => undefined);
      }
      setStoredToken(null);
      applyProfile(null);
    } finally {
      setLoading(false);
    }
  }, [applyProfile, ensureSupabaseClient]);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    void (async () => {
      await loadSession();
      if (supabaseClient) {
        const { data } = supabaseClient.auth.onAuthStateChange((event, session) => {
          if (event === "SIGNED_OUT") {
            setStoredToken(null);
            applyProfile(null);
            queryClient.clear();
          } else if (
            event === "TOKEN_REFRESHED" &&
            session?.access_token &&
            window.location.pathname !== "/auth/callback" &&
            !getStoredToken()
          ) {
            setStoredToken(session.access_token);
          }
        });
        unsubscribe = () => data.subscription.unsubscribe();
      }
    })();
    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [applyProfile, loadSession, queryClient]);

  const login = async (email: string, password: string, orgTypeCode?: string): Promise<LoginResult> => {
    const cleanOrgType = orgTypeCode?.trim() || undefined;
    if (authProvider === "supabase" && supabaseClient) {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error || !data.session?.access_token) {
        throw new Error(error?.message || "Supabase sign-in failed.");
      }
      setStoredToken(data.session.access_token);
      try {
        const validation = await apiRequest<AuthResponse>("/api/auth/validate-organization", {
          method: "POST",
          body: JSON.stringify({ org_type_code: cleanOrgType || undefined }),
        });
        setStoredToken(validation.access_token);
        const authorizedOrgId = validation.authorized_organization_id ?? null;
        applyProfile(
          validation.user,
          cleanOrgType ? authorizedOrgId : validation.authorized_organization_id ?? undefined
        );
        return {
          user: validation.user,
          authorizedOrganizationId: authorizedOrgId,
          requiresOnboarding: Boolean(validation.requires_onboarding),
        };
      } catch (err) {
        await supabaseClient.auth.signOut().catch(() => undefined);
        setStoredToken(null);
        applyProfile(null);
        throw err;
      }
    }

    const res = await apiRequest<AuthResponse>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          ...(cleanOrgType ? { org_type_code: cleanOrgType } : {}),
        }),
      },
      false
    );
    setStoredToken(res.access_token);
    applyProfile(
      res.user,
      cleanOrgType ? (res.authorized_organization_id ?? null) : res.authorized_organization_id ?? undefined
    );
    return {
      user: res.user,
      authorizedOrganizationId: res.authorized_organization_id ?? null,
      requiresOnboarding: Boolean(res.requires_onboarding),
    };
  };

  const loginWithGoogle = async (orgTypeCode?: string): Promise<void> => {
    const cleanOrgType = orgTypeCode?.trim() || "";
    const { client, provider } = await ensureSupabaseClient();
    if (provider !== "supabase" || !client) {
      throw new Error("OAUTH_NOT_CONFIGURED");
    }

    const nonce = saveOAuthContext(cleanOrgType);
    const callbackUrl = new URL("/auth/callback", window.location.origin);
    callbackUrl.searchParams.set("oauth_state", nonce);
    if (cleanOrgType) {
      callbackUrl.searchParams.set("orgType", cleanOrgType);
    }

    const { data, error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: callbackUrl.toString(),
        queryParams: {
          prompt: "select_account",
        },
      },
    });
    if (error) {
      clearOAuthContext();
      throw new Error(error.message);
    }
    if (data?.url) {
      window.location.assign(data.url);
    }
  };

  const completeGoogleCallback = useCallback(
    async (params: OAuthCallbackParams): Promise<OAuthCallbackResult> => {
      const stored = readOAuthContext();
      const { client, provider } = await ensureSupabaseClient();

      if (params.errorCode || params.errorDescription) {
        clearOAuthContext();
        const combined = `${params.errorCode || ""} ${params.errorDescription || ""}`.toLowerCase();
        if (combined.includes("access_denied") || combined.includes("cancel") || combined.includes("denied")) {
          throw new Error("OAUTH_CANCELLED");
        }
        throw new Error(params.errorDescription || params.errorCode || "Google authentication failed.");
      }

      if (!stored || Date.now() - stored.createdAt > OAUTH_STATE_TTL_MS) {
        clearOAuthContext();
        if (client) await client.auth.signOut().catch(() => undefined);
        setStoredToken(null);
        applyProfile(null);
        throw new Error("OAUTH_INVALID_STATE");
      }

      if (params.oauthState && params.oauthState !== stored.nonce) {
        clearOAuthContext();
        if (client) await client.auth.signOut().catch(() => undefined);
        setStoredToken(null);
        applyProfile(null);
        throw new Error("OAUTH_INVALID_STATE");
      }

      if (
        stored.orgType &&
        params.urlOrgType &&
        stored.orgType.toLowerCase() !== params.urlOrgType.trim().toLowerCase()
      ) {
        clearOAuthContext();
        if (client) await client.auth.signOut().catch(() => undefined);
        setStoredToken(null);
        applyProfile(null);
        throw new Error("OAUTH_INVALID_STATE");
      }

      const resolvedOrgType = stored.orgType || params.urlOrgType?.trim() || "";
      clearOAuthContext();

      if (provider !== "supabase" || !client) {
        throw new Error("OAUTH_NOT_CONFIGURED");
      }

      let { data: sessionData, error: sessionErr } = await client.auth.getSession();
      if (!sessionData.session && params.code) {
        const exchanged = await client.auth.exchangeCodeForSession(params.code);
        sessionData = { session: exchanged.data.session };
        sessionErr = exchanged.error;
      }

      if (sessionErr || !sessionData.session?.access_token) {
        throw new Error("OAUTH_MISSING_SESSION");
      }

      setStoredToken(sessionData.session.access_token);
      try {
        const res = await apiRequest<AuthResponse>("/api/auth/validate-organization", {
          method: "POST",
          body: JSON.stringify({ org_type_code: resolvedOrgType || undefined }),
        });
        setStoredToken(res.access_token);
        const authorizedOrgId = res.authorized_organization_id ?? null;
        applyProfile(
          res.user,
          resolvedOrgType ? authorizedOrgId : res.authorized_organization_id ?? undefined
        );
        return {
          user: res.user,
          authorizedOrganizationId: authorizedOrgId,
          requiresOnboarding: Boolean(res.requires_onboarding),
          orgTypeCode: res.authorized_org_type_code || resolvedOrgType,
        };
      } catch (err) {
        await client.auth.signOut().catch(() => undefined);
        setStoredToken(null);
        applyProfile(null);
        throw err;
      }
    },
    [applyProfile, ensureSupabaseClient]
  );

  const register = async (payload: {
    email: string;
    password: string;
    full_name: string;
    role: "owner" | "tenant" | "user" | "member";
    phone?: string;
    district?: string;
    state?: string;
  }): Promise<UserProfile> => {
    if (authProvider === "supabase" && supabaseClient) {
      const { data, error } = await supabaseClient.auth.signUp({
        email: payload.email,
        password: payload.password,
        options: {
          data: { full_name: payload.full_name, role: payload.role },
        },
      });
      if (error) {
        throw new Error(error.message);
      }
      if (data.session?.access_token) {
        setStoredToken(data.session.access_token);
        const profile = await apiRequest<UserProfile>("/api/auth/me");
        applyProfile(profile);
        return profile;
      }
      throw new Error("Account created. Please check your email to confirm before signing in.");
    }

    const res = await apiRequest<AuthResponse>(
      "/api/auth/register",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      false
    );
    setStoredToken(res.access_token);
    applyProfile(res.user);
    return res.user;
  };

  const logout = async () => {
    try {
      if (getStoredToken()) {
        await apiRequest("/api/auth/logout", { method: "POST" });
      }
      if (supabaseClient) {
        await supabaseClient.auth.signOut();
      }
    } catch {
      // always clear local session
    } finally {
      clearOAuthContext();
      try {
        sessionStorage.removeItem(PENDING_ORG_TYPE_STORAGE_KEY);
      } catch {
        // ignore storage cleanup errors
      }
      setStoredToken(null);
      applyProfile(null);
      queryClient.clear();
    }
  };

  const refreshProfile = async (): Promise<UserProfile | null> => {
    const profile = await apiRequest<UserProfile>("/api/auth/me");
    applyProfile(profile);
    return profile;
  };

  const requestPasswordReset = async (email: string) => {
    if (authProvider === "supabase" && supabaseClient) {
      const { error } = await supabaseClient.auth.resetPasswordForEmail(email);
      if (error) throw new Error(error.message);
      return { message: "Password reset email sent via Supabase." };
    }
    return apiRequest<{ message: string; dev_reset_token?: string }>(
      "/api/auth/forgot-password",
      { method: "POST", body: JSON.stringify({ email }) },
      false
    );
  };

  const completePasswordReset = async (token: string, newPassword: string) => {
    return apiRequest<{ message: string }>(
      "/api/auth/reset-password",
      { method: "POST", body: JSON.stringify({ token, new_password: newPassword }) },
      false
    );
  };

  const activeMembership = activeOrgId
    ? (user?.memberships || []).find((m) => m.organization_id === activeOrgId) || null
    : null;

  const hasOrgPermission = (permKey: string): boolean => {
    if (!user) return false;
    if (!activeMembership) return user.role === "owner";
    return activeMembership.effective_permissions.includes(permKey);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authProvider,
        googleOAuthEnabled,
        activeOrgId,
        activeMembership,
        setActiveOrgId,
        hasOrgPermission,
        login,
        loginWithGoogle,
        completeGoogleCallback,
        register,
        logout,
        refreshProfile,
        requestPasswordReset,
        completePasswordReset,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function getDefaultDashboardPath(role: string, user?: UserProfile | null): string {
  if (user?.is_super_admin || role === "admin") return "/super-admin";
  if (user) {
    const memberships = user.memberships || [];
    if (memberships.length > 0) {
      return "/org";
    }
    return "/onboarding";
  }
  if (role === "tenant") return "/tenant";
  return "/dashboard";
}
