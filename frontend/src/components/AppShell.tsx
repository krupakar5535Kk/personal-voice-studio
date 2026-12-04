"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AudioWaveform,
  FileAudio2,
  FileText,
  FolderKanban,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic2,
  RefreshCw,
  Settings,
  X,
} from "lucide-react";
import { useStudio } from "@/context/StudioContext";
import { StudioAudioPlayer } from "@/components/StudioAudioPlayer";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, subtitle: "Studio telemetry and quick launch" },
  { href: "/profiles", label: "My Voice Profiles", icon: Mic2, subtitle: "Independent speaker voices, consent, and reference audio" },
  { href: "/scripts", label: "Script Studio", icon: FileText, subtitle: "Telugu & English script editor with verbatim preservation" },
  { href: "/projects", label: "My Projects", icon: FolderKanban, subtitle: "Organize scripts, default voices, and production batches" },
  { href: "/generate", label: "Voice Generation", icon: AudioWaveform, subtitle: "SPRING_F5 + Vocos long-form speech synthesis console" },
  { href: "/history", label: "Generation History", icon: History, subtitle: "Audit past runs, inspect sections, and resume active jobs" },
  { href: "/exports", label: "Audio and Exports", icon: FileAudio2, subtitle: "Master waveform playback and WAV / MP3 / SRT export" },
  { href: "/settings", label: "Settings", icon: Settings, subtitle: "Backend diagnostics, Stage 7F engine status, and theme" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const {
    apiBaseUrl,
    cloudMode,
    authLoading,
    user,
    signOut,
    connectionState,
    backendReachable,
    health,
    engine,
    checkingStatus,
    statusError,
    refreshSystemStatus,
    activeTrack,
    clearTrack,
  } = useStudio();

  const isAuthRoute = pathname === "/login" || pathname === "/reset-password";

  useEffect(() => {
    if (cloudMode && !authLoading && !user && !isAuthRoute) {
      router.replace("/login");
    }
  }, [authLoading, cloudMode, isAuthRoute, router, user]);

  if (isAuthRoute) {
    return <>{children}</>;
  }

  if (cloudMode && (authLoading || !user)) {
    return (
      <main
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          padding: "1.5rem",
          background: "var(--bg-canvas)",
        }}
      >
        <div className="card" style={{ padding: "1.5rem 2rem", textAlign: "center" }}>
          <div style={{ fontWeight: 600 }}>
            {authLoading ? "Verifying studio session..." : "Redirecting to sign in..."}
          </div>
        </div>
      </main>
    );
  }

  const currentNav = NAV_ITEMS.find((item) => item.href === pathname) || NAV_ITEMS[0];

  const engineBadge =
    connectionState === "checking" ? (
      <span className="badge badge-muted">Connecting...</span>
    ) : connectionState === "pending_cloud_backend" ? (
      <span className="badge badge-warn">Setup Pending</span>
    ) : connectionState === "offline" ? (
      <span className="badge badge-danger">{cloudMode ? "Generator Offline" : "Backend Disconnected"}</span>
    ) : connectionState === "reconnecting" ? (
      <span className="badge badge-warn">Recovering Connection...</span>
    ) : connectionState === "loading_model" ? (
      <span className="badge badge-info">Starting Engine...</span>
    ) : connectionState === "processing" ? (
      <span className="badge badge-info">Generation in Progress</span>
    ) : connectionState === "ready" ? (
      <span className="badge badge-success">Ready to Generate</span>
    ) : (
      <span className="badge badge-danger">Generator Error</span>
    );

  return (
    <div className="studio-layout">
      <div
        className={`sidebar-backdrop ${mobileNavOpen ? "open" : ""}`}
        onClick={() => setMobileNavOpen(false)}
      />

      <aside className={`studio-sidebar ${mobileNavOpen ? "open" : ""}`} aria-label="Primary studio navigation">
        <div className="row-between">
          <div className="brand-block">
            <div className="brand-mark">
              <AudioWaveform size={20} />
            </div>
            <div>
              <div className="brand-title">Personal Voice Studio</div>
              <div className="brand-subtitle">SPRING_F5 · CPU Local</div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm mobile-menu-btn"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={16} />
          </button>
        </div>

        <div>
          <div className="nav-section-label">Workspace</div>
          <nav className="nav-list">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`nav-link ${isActive ? "active" : ""}`}
                  onClick={() => setMobileNavOpen(false)}
                >
                  <Icon size={17} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div style={{ marginTop: "auto" }} className="panel-elevated stack-sm">
          <div className="row-between">
            <span style={{ fontSize: "0.78rem", fontWeight: 700 }}>
              {cloudMode ? "Studio Generator" : "Local Backend"}
            </span>
            <Activity size={14} />
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
            {connectionState === "pending_cloud_backend"
              ? "Setup pending"
              : cloudMode
                ? connectionState === "ready"
                  ? "Ready to generate"
                  : connectionState === "processing"
                    ? "Generation in progress"
                    : connectionState === "reconnecting"
                      ? "Recovering connection..."
                      : connectionState === "loading_model"
                        ? "Starting engine..."
                        : "Generator offline"
                : backendReachable
                  ? `Database: ${health?.database || "ok"} · Worker: ${health?.worker_alive ? "alive" : "idle"}`
                  : `Offline (${apiBaseUrl})`}
          </div>
          {cloudMode && health?.worker_last_seen_at ? (
            <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
              Last active: {new Date(health.worker_last_seen_at).toLocaleTimeString()}
            </div>
          ) : null}
          {cloudMode && user ? (
            <div
              style={{
                borderTop: "1px solid var(--border-subtle)",
                paddingTop: "0.5rem",
                marginTop: "0.25rem",
                display: "flex",
                flexDirection: "column",
                gap: "0.4rem",
              }}
            >
              <div
                style={{
                  fontSize: "0.72rem",
                  color: "var(--text-secondary)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
                title={user.email || undefined}
              >
                {user.email}
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void signOut().then(() => router.replace("/login"))}
              >
                <LogOut size={13} />
                <span>Sign Out</span>
              </button>
            </div>
          ) : null}
        </div>
      </aside>

      <div className="studio-main-wrap">
        <header className="studio-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-sm mobile-menu-btn"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={17} />
            </button>
            <div style={{ minWidth: 0 }}>
              <h1 className="topbar-title">{currentNav.label}</h1>
              <div className="topbar-subtitle">{currentNav.subtitle}</div>
            </div>
          </div>

          <div className="topbar-right">
            {engineBadge}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void refreshSystemStatus()}
              disabled={checkingStatus}
              title="Re-check FastAPI health and engine readiness"
            >
              <RefreshCw size={14} />
              <span>{checkingStatus ? "Checking..." : "Refresh"}</span>
            </button>
          </div>
        </header>

        <main className="studio-content stack-lg">
          {connectionState === "pending_cloud_backend" ? (
            <div className="alert alert-info" role="status">
              <div style={{ flex: 1 }}>
                <strong>Vercel Frontend Active — Cloud Backend Integration Pending:</strong> Speech synthesis
                (SPRING_F5 + Vocos) runs locally on the Project Owner&apos;s Intel Mac and is not exposed publicly.{" "}
                <Link href="/settings" style={{ textDecoration: "underline", fontWeight: 600 }}>
                  View deployment status
                </Link>
              </div>
            </div>
          ) : null}

          {connectionState === "offline" && statusError ? (
            <div className={cloudMode ? "alert alert-warn" : "alert alert-error"} role="alert">
              <div style={{ flex: 1 }}>
                <strong>{cloudMode ? "Generator Offline:" : "Backend Connection Lost:"}</strong>{" "}
                {cloudMode
                  ? "The voice generator is currently unreachable. You can still queue requests—they will start automatically once it is back online."
                  : statusError}{" "}
                <Link href="/settings" style={{ textDecoration: "underline", fontWeight: 600 }}>
                  View status
                </Link>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => void refreshSystemStatus()}>
                Refresh
              </button>
            </div>
          ) : null}

          {connectionState === "reconnecting" ? (
            <div className="alert alert-warn" role="status">
              <div style={{ flex: 1 }}>
                <strong>Recovering Connection:</strong> Re-establishing connection to the voice generator. Active or
                queued jobs remain safe.
              </div>
              <button type="button" className="btn btn-sm" onClick={() => void refreshSystemStatus()}>
                Refresh
              </button>
            </div>
          ) : null}

          {connectionState === "processing" ? (
            <div className="alert alert-info" role="status">
              <div style={{ flex: 1 }}>
                <strong>Generation in Progress:</strong> Your voice audio is currently being synthesized.
              </div>
            </div>
          ) : null}

          {connectionState === "loading_model" ? (
            <div className="alert alert-info" role="status">
              <div style={{ flex: 1 }}>
                {cloudMode ? (
                  <>
                    <strong>Starting Engine:</strong> Preparing the voice model (~20–30s). Any queued requests will
                    begin automatically.
                  </>
                ) : (
                  <>
                    <strong>Backend Online — Model Loading:</strong> FastAPI is connected ({apiBaseUrl}) while the
                    voice model initializes (~15–20s).
                  </>
                )}
              </div>
            </div>
          ) : null}

          {connectionState === "error" ? (
            <div className="alert alert-warn" role="status">
              <div style={{ flex: 1 }}>
                <strong>Backend Online — Engine Unavailable:</strong>{" "}
                {statusError || engine?.error_message || `Status is '${engine?.status || "unavailable"}'.`} Generation
                jobs will return HTTP 503 until the Stage 7F engine initializes.
              </div>
            </div>
          ) : null}

          {children}
        </main>

        {activeTrack ? (
          <div className="dock-player" aria-label="Studio playback bar">
            <StudioAudioPlayer
              src={activeTrack.src}
              title={activeTrack.title}
              subtitle={activeTrack.subtitle}
              profileName={activeTrack.profileName}
              recordingLabel={activeTrack.recordingLabel}
              compact
              onClose={clearTrack}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
