import type { EngineStatusResponse, HealthResponse } from "@/types/api";

export type BackendConnectionState =
  | "checking"
  | "offline"
  | "reconnecting"
  | "loading_model"
  | "processing"
  | "ready"
  | "error"
  | "pending_cloud_backend";

export function deriveConnectionState(
  reachable: boolean,
  engine: EngineStatusResponse | null,
  health: HealthResponse | null,
): BackendConnectionState {
  if (!reachable) return "offline";
  const st = (engine?.status || health?.engine_status || "").toLowerCase();
  if (st === "offline") return "offline";
  if (st === "reconnecting") return "reconnecting";
  if (st === "processing") return "processing";
  if (engine?.ready || health?.engine_ready) return "ready";
  if (st === "initializing" || st === "not_initialized" || st === "loading") return "loading_model";
  return "error";
}
