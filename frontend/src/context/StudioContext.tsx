"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { ApiError, getApiBaseUrl, getEngineStatus, getHealth, getLanguages, isBackendConfigured } from "@/lib/api";
import { type BackendConnectionState, deriveConnectionState } from "@/lib/connection";
import { getSupabaseClient, isCloudMode } from "@/lib/supabaseClient";
import type { EngineStatusResponse, HealthResponse, LanguagesResponse } from "@/types/api";

export type StudioTheme = "dark" | "light";
export type { BackendConnectionState };

export interface GlobalAudioTrack {
  src: string;
  title: string;
  subtitle: string;
  profileName?: string;
  recordingLabel?: string;
  jobId?: string;
  segmentIndex?: number | null;
}

interface StudioContextValue {
  apiBaseUrl: string;
  cloudMode: boolean;
  authLoading: boolean;
  user: User | null;
  session: Session | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  health: HealthResponse | null;
  engine: EngineStatusResponse | null;
  languages: LanguagesResponse | null;
  connectionState: BackendConnectionState;
  backendReachable: boolean;
  statusError: string | null;
  lastCheckedAt: string | null;
  checkingStatus: boolean;
  theme: StudioTheme;
  setTheme: (next: StudioTheme) => void;
  refreshSystemStatus: () => Promise<void>;
  activeTrack: GlobalAudioTrack | null;
  playTrack: (track: GlobalAudioTrack) => void;
  clearTrack: () => void;
}

const StudioContext = createContext<StudioContextValue | undefined>(undefined);

const THEME_STORAGE_KEY = "pvs_studio_theme_v1";

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const cloudMode = isCloudMode();
  const apiBaseUrl = cloudMode ? "Supabase Cloud" : getApiBaseUrl();
  const [authLoading, setAuthLoading] = useState<boolean>(cloudMode);
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [engine, setEngine] = useState<EngineStatusResponse | null>(null);
  const [languages, setLanguages] = useState<LanguagesResponse | null>(null);
  const [connectionState, setConnectionState] = useState<BackendConnectionState>("checking");
  const [backendReachable, setBackendReachable] = useState<boolean>(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [checkingStatus, setCheckingStatus] = useState<boolean>(true);
  const [theme, setThemeState] = useState<StudioTheme>("dark");
  const [activeTrack, setActiveTrack] = useState<GlobalAudioTrack | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "light" || saved === "dark") {
        setThemeState(saved);
        document.documentElement.setAttribute("data-theme", saved);
      } else {
        document.documentElement.setAttribute("data-theme", "dark");
      }
    } catch {
      document.documentElement.setAttribute("data-theme", "dark");
    }
  }, []);

  useEffect(() => {
    if (!cloudMode) {
      setAuthLoading(false);
      return;
    }

    const supabase = getSupabaseClient();
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      setUser(data.session?.user ?? null);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      setUser(nextSession?.user ?? null);
      setAuthLoading(false);
      if (!nextSession) {
        setActiveTrack(null);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [cloudMode]);

  const setTheme = useCallback((next: StudioTheme) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
      document.documentElement.setAttribute("data-theme", next);
    } catch {
      // ignore storage failure
    }
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const signOut = useCallback(async () => {
    if (!cloudMode) return;
    const supabase = getSupabaseClient();
    await supabase.auth.signOut();
    setActiveTrack(null);
  }, [cloudMode]);

  const requestPasswordReset = useCallback(async (email: string) => {
    const supabase = getSupabaseClient();
    const redirectTo =
      typeof window !== "undefined" ? `${window.location.origin}/reset-password` : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const refreshSystemStatus = useCallback(async () => {
    if (cloudMode && !session) {
      setHealth(null);
      setEngine(null);
      setLanguages(null);
      setBackendReachable(false);
      setConnectionState("checking");
      setStatusError(null);
      setCheckingStatus(false);
      return;
    }

    if (!isBackendConfigured()) {
      setHealth(null);
      setEngine(null);
      setLanguages(null);
      setBackendReachable(false);
      setConnectionState("pending_cloud_backend");
      setStatusError(
        "Remote backend integration is pending. Local Mac FastAPI inference is kept private and is not exposed publicly.",
      );
      setLastCheckedAt(new Date().toISOString());
      setCheckingStatus(false);
      return;
    }

    setCheckingStatus(true);
    try {
      const h = await getHealth();
      setHealth(h);
      setBackendReachable(true);

      const [e, l] = await Promise.all([getEngineStatus(), getLanguages()]);
      setEngine(e);
      setLanguages(l);

      const nextState = deriveConnectionState(true, e, h);
      setConnectionState(nextState);
      if (nextState === "ready" || nextState === "loading_model" || nextState === "processing") {
        setStatusError(null);
      } else {
        setStatusError(e.error_message || `Engine status: ${e.status}`);
      }
      setLastCheckedAt(new Date().toISOString());
    } catch (err) {
      if (err instanceof ApiError && !err.isNetworkError && err.status >= 400) {
        setBackendReachable(true);
        setConnectionState("error");
        setStatusError(`Backend responded with HTTP ${err.status}: ${err.detail}`);
      } else {
        setHealth(null);
        setEngine(null);
        setBackendReachable(false);
        setConnectionState("offline");
        setStatusError(
          err instanceof ApiError
            ? `Backend offline at ${apiBaseUrl}: ${err.detail}`
            : `Backend unreachable at ${apiBaseUrl}.`,
        );
      }
      setLastCheckedAt(new Date().toISOString());
    } finally {
      setCheckingStatus(false);
    }
  }, [apiBaseUrl, cloudMode, session]);

  useEffect(() => {
    if (cloudMode && authLoading) return;
    void refreshSystemStatus();
  }, [authLoading, cloudMode, refreshSystemStatus]);

  useEffect(() => {
    if (connectionState === "pending_cloud_backend") {
      return;
    }
    if (cloudMode && (!session || authLoading)) {
      return;
    }
    const intervalMs =
      connectionState === "offline" ||
      connectionState === "reconnecting" ||
      connectionState === "loading_model" ||
      connectionState === "processing" ||
      connectionState === "checking"
        ? 4000
        : 15000;
    const timer = window.setInterval(() => {
      void refreshSystemStatus();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [authLoading, cloudMode, connectionState, refreshSystemStatus, session]);

  const playTrack = useCallback((track: GlobalAudioTrack) => {
    setActiveTrack(track);
  }, []);

  const clearTrack = useCallback(() => {
    setActiveTrack(null);
  }, []);

  return (
    <StudioContext.Provider
      value={{
        apiBaseUrl,
        cloudMode,
        authLoading,
        user,
        session,
        signIn,
        signOut,
        requestPasswordReset,
        updatePassword,
        health,
        engine,
        languages,
        connectionState,
        backendReachable,
        statusError,
        lastCheckedAt,
        checkingStatus,
        theme,
        setTheme,
        refreshSystemStatus,
        activeTrack,
        playTrack,
        clearTrack,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error("useStudio must be used inside StudioProvider.");
  }
  return ctx;
}
