"use client";

import React from "react";
import { Activity, Cpu, Database, Languages, Moon, RefreshCw, Sun } from "lucide-react";
import { useStudio } from "@/context/StudioContext";
import { formatDateTime, formatExactSeconds } from "@/lib/format";
import { ErrorBanner, InfoBanner } from "@/components/StateBoxes";
import { StatusBadge } from "@/components/StatusBadge";

export default function SettingsPage() {
  const {
    apiBaseUrl,
    cloudMode,
    user,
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
  } = useStudio();

  const frozen = engine?.frozen_config;

  return (
    <div className="stack-lg">
      {connectionState === "pending_cloud_backend" ? (
        <InfoBanner message="This Vercel deployment hosts the Next.js frontend only. Cloud database, authentication, and private Mac worker connectivity are scheduled for the next integration phase." />
      ) : null}

      {connectionState === "offline" && statusError ? (
        <ErrorBanner
          title="Backend Disconnected"
          message={statusError}
          onRetry={() => void refreshSystemStatus()}
        />
      ) : null}

      {connectionState === "loading_model" ? (
        <InfoBanner message="Backend is online. SPRING_F5 + Vocos checkpoints are loading onto CPU (~15–20s); status updates automatically every 2 seconds." />
      ) : null}

      {connectionState === "error" ? (
        <ErrorBanner
          title="Backend Online · Engine Error"
          message={statusError || engine?.error_message || `Engine reported status '${engine?.status || "error"}'.`}
          onRetry={() => void refreshSystemStatus()}
        />
      ) : null}

      <div className="grid-2">
        {/* Backend Connectivity */}
        <section className="panel stack-md">
          <div className="row-between">
            <div className="row-wrap">
              <Activity size={18} />
              <h2 className="panel-title">Backend Connection Status</h2>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void refreshSystemStatus()}
              disabled={checkingStatus}
            >
              <RefreshCw size={14} />
              <span>{checkingStatus ? "Checking..." : "Re-check Now"}</span>
            </button>
          </div>

          <div className="table-wrap">
            <table className="studio-table">
              <tbody>
                <tr>
                  <th>Backend Mode</th>
                  <td className="mono">
                    {cloudMode
                      ? `Supabase Cloud (${user?.email || "authenticated"})`
                      : apiBaseUrl || "Not configured (Local Mac backend kept private)"}
                  </td>
                </tr>
                <tr>
                  <th>API Documentation</th>
                  <td className="mono">
                    {cloudMode ? (
                      "Supabase PostgREST & RPCs (authenticated browser session)"
                    ) : apiBaseUrl ? (
                      <a
                        href={`${apiBaseUrl}/docs`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ textDecoration: "underline" }}
                      >
                        {apiBaseUrl}/docs
                      </a>
                    ) : (
                      "Available locally on Mac FastAPI only"
                    )}
                  </td>
                </tr>
                <tr>
                  <th>Connection</th>
                  <td>
                    <StatusBadge
                      status={
                        connectionState === "pending_cloud_backend"
                          ? "pending"
                          : backendReachable
                            ? "ok"
                            : "error"
                      }
                      label={
                        connectionState === "pending_cloud_backend"
                          ? "Integration Pending"
                          : backendReachable
                            ? "Connected"
                            : "Disconnected"
                      }
                    />
                  </td>
                </tr>
                <tr>
                  <th>{cloudMode ? "Cloud Database" : "SQLite Database"}</th>
                  <td>
                    {backendReachable && health ? (
                      <StatusBadge status={health.database} />
                    ) : (
                      <StatusBadge status="unavailable" label="Unknown (Disconnected)" />
                    )}
                  </td>
                </tr>
                <tr>
                  <th>Background Worker</th>
                  <td>
                    {backendReachable && health ? (
                      <StatusBadge
                        status={
                          connectionState === "reconnecting"
                            ? "pending"
                            : health.worker_alive
                              ? "active"
                              : "unavailable"
                        }
                        label={
                          connectionState === "processing"
                            ? `Processing (${health.worker_current_job_id || "job"})`
                            : connectionState === "reconnecting"
                              ? "Reconnecting..."
                              : connectionState === "loading_model"
                                ? "Initializing"
                                : health.worker_alive
                                  ? "Alive"
                                  : "Stopped"
                        }
                      />
                    ) : (
                      <StatusBadge status="unavailable" label="Unknown (Disconnected)" />
                    )}
                  </td>
                </tr>
                {cloudMode ? (
                  <tr>
                    <th>Worker Last Seen</th>
                    <td>
                      {health?.worker_last_seen_at ? formatDateTime(health.worker_last_seen_at) : "—"}
                    </td>
                  </tr>
                ) : null}
                <tr>
                  <th>Last Checked</th>
                  <td>{formatDateTime(lastCheckedAt)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Engine Readiness */}
        <section className="panel stack-md">
          <div className="row-wrap">
            <Cpu size={18} />
            <h2 className="panel-title">Voice Engine Readiness (Stage 7F Frozen)</h2>
          </div>

          <div className="table-wrap">
            <table className="studio-table">
              <tbody>
                <tr>
                  <th>Engine Ready</th>
                  <td>
                    {connectionState === "pending_cloud_backend" ? (
                      <StatusBadge status="pending" label="Pending Cloud Integration (Local Mac Only)" />
                    ) : connectionState === "offline" ? (
                      <StatusBadge status="unavailable" label="Unavailable (Backend Offline)" />
                    ) : connectionState === "loading_model" ? (
                      <StatusBadge status="running" label="Model Loading (CPU)..." />
                    ) : engine?.ready ? (
                      <StatusBadge status="ready" label="Ready (CPU)" />
                    ) : (
                      <StatusBadge status="error" label={`Not Ready (${engine?.status || "unknown"})`} />
                    )}
                  </td>
                </tr>
                <tr>
                  <th>Startup Load Time</th>
                  <td>{engine ? formatExactSeconds(engine.load_duration_seconds) : "—"}</td>
                </tr>
                <tr>
                  <th>Model / Vocoder</th>
                  <td>{frozen ? `${frozen.model_name} + ${frozen.vocoder_name}` : "SPRING_F5 + vocos (Stage 7F)"}</td>
                </tr>
                <tr>
                  <th>Execution Device</th>
                  <td className="mono">{frozen ? frozen.device : "cpu"}</td>
                </tr>
                <tr>
                  <th>Frozen Parameters</th>
                  <td className="mono">
                    {frozen
                      ? `CFG=${frozen.cfg_strength} · NFE=${frozen.nfe_step} · Sway=${frozen.sway_sampling_coef} · Speed=${frozen.speed} · ODE=${frozen.ode_method} · EMA=${String(frozen.use_ema)}`
                      : "CFG=2.0 · NFE=16 · Sway=-1.0 · Speed=1.0 · ODE=euler · EMA=true"}
                  </td>
                </tr>
                <tr>
                  <th>Output Audio Format</th>
                  <td>
                    {frozen
                      ? `${frozen.sample_rate} Hz · ${frozen.channels} ch · ${frozen.subtype} WAV + 192 kbps MP3 + SRT`
                      : "24000 Hz · Mono · PCM_16 WAV + 192 kbps MP3 + SRT"}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div className="grid-2">
        {/* Supported Languages */}
        <section className="panel stack-md">
          <div className="row-wrap">
            <Languages size={18} />
            <h2 className="panel-title">Supported Languages & Script Rules</h2>
          </div>
          {languages ? (
            <div className="stack-sm">
              {languages.languages.map((lang) => (
                <div key={lang.code} className="panel-elevated row-between">
                  <div>
                    <strong>{lang.name}</strong> (<span className="mono">{lang.code}</span>)
                  </div>
                  <span className="badge badge-info">Script: {lang.script}</span>
                </div>
              ))}
              <div className="field-hint">
                Mixed-script input supported:{" "}
                <strong>{languages.mixed_script_supported ? "Yes" : "No"}</strong> · Explicit primary TTS language
                required at job submission:{" "}
                <strong>{languages.explicit_language_required_for_tts ? "Yes (en or te)" : "No"}</strong>
              </div>
            </div>
          ) : (
            <div className="field-hint">Connect to the backend to inspect live language capabilities.</div>
          )}
        </section>

        {/* Data Layout & Theme Preference */}
        <section className="panel stack-md">
          <div className="row-wrap">
            <Database size={18} />
            <h2 className="panel-title">Workspace Storage & Appearance</h2>
          </div>

          <div className="panel-elevated stack-sm">
            <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>Theme Preference</div>
            <div className="row-wrap">
              <button
                type="button"
                className={`btn btn-sm ${theme === "dark" ? "btn-primary" : ""}`}
                onClick={() => setTheme("dark")}
              >
                <Moon size={14} />
                <span>Studio Dark (Default)</span>
              </button>
              <button
                type="button"
                className={`btn btn-sm ${theme === "light" ? "btn-primary" : ""}`}
                onClick={() => setTheme("light")}
              >
                <Sun size={14} />
                <span>Daylight Studio</span>
              </button>
            </div>
          </div>

          <div className="panel-elevated stack-sm">
            <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>Stage 8 Local Data Storage Layout</div>
            <div className="field-hint mono" style={{ lineHeight: 1.7 }}>
              data/database/studio.db (SQLite WAL)
              <br />
              data/voice_profiles/&lt;profile_id&gt;/&#123;originals,processed&#125;/
              <br />
              data/generation_jobs/&lt;job_id&gt;/segments/
              <br />
              data/generated_audio/ &amp; data/exports/
              <br />
              data/logs/backend.log
            </div>
            <div className="field-hint">
              Configured server root is controlled by backend `PVS_DATA_DIR` (defaults to workspace `data/`).
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
