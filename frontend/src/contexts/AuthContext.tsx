import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { apiRequest, getStoredToken, setStoredToken } from "../services/api";
import type { AuthResponse, UserProfile } from "../types";

interface AuthConfig {
  auth_provider: "local" | "supabase";
  supabase_url?: string | null;
  supabase_anon_key?: string | null;
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  authProvider: "local" | "supabase";
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    role: "owner" | "tenant";
    phone?: string;
    district?: string;
    state?: string;
  }) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ message: string; dev_reset_token?: string }>;
  completePasswordReset: (token: string, newPassword: string) => Promise<{ message: string }>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

let supabaseClient: SupabaseClient | null = null;

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authProvider, setAuthProvider] = useState<"local" | "supabase">("local");

  const loadSession = useCallback(async () => {
    setLoading(true);
    try {
      const cfg = await apiRequest<AuthConfig>("/api/auth/config", {}, false);
      setAuthProvider(cfg.auth_provider);
      if (cfg.auth_provider === "supabase" && cfg.supabase_url && cfg.supabase_anon_key) {
        supabaseClient = createClient(cfg.supabase_url, cfg.supabase_anon_key);
        const { data } = await supabaseClient.auth.getSession();
        if (data.session?.access_token) {
          setStoredToken(data.session.access_token);
        }
      }
      if (getStoredToken()) {
        const profile = await apiRequest<UserProfile>("/api/auth/me");
        setUser(profile);
      } else {
        setUser(null);
      }
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const login = async (email: string, password: string): Promise<UserProfile> => {
    if (authProvider === "supabase" && supabaseClient) {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error || !data.session?.access_token) {
        throw new Error(error?.message || "Supabase sign-in failed.");
      }
      setStoredToken(data.session.access_token);
      const profile = await apiRequest<UserProfile>("/api/auth/me");
      setUser(profile);
      return profile;
    }

    const res = await apiRequest<AuthResponse>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ email, password }),
      },
      false
    );
    setStoredToken(res.access_token);
    setUser(res.user);
    return res.user;
  };

  const register = async (payload: {
    email: string;
    password: string;
    full_name: string;
    role: "owner" | "tenant";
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
        setUser(profile);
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
    setUser(res.user);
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
      setStoredToken(null);
      setUser(null);
    }
  };

  const refreshProfile = async () => {
    const profile = await apiRequest<UserProfile>("/api/auth/me");
    setUser(profile);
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

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authProvider,
        login,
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

export function getDefaultDashboardPath(role: string): string {
  if (role === "admin") return "/admin";
  if (role === "tenant") return "/tenant";
  return "/dashboard";
}
