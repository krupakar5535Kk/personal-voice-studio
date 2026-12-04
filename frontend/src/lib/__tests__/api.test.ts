import assert from "node:assert/strict";
import test from "node:test";
import {
  ApiError,
  createProfile,
  extractErrorMessage,
  formatApiErrorForUser,
  getEngineStatus,
  getHealth,
  getJobExportUrl,
  getSegmentAudioUrl,
  submitGenerationJob,
} from "../api.ts";
import { deriveConnectionState } from "../connection.ts";

test("extractErrorMessage handles FastAPI string details and Pydantic validation arrays", () => {
  assert.equal(extractErrorMessage({ detail: "Profile not found" }, "Fallback"), "Profile not found");
  assert.equal(
    extractErrorMessage({ detail: [{ loc: ["body", "consent_confirmed"], msg: "Field required" }] }, "Fallback"),
    "body.consent_confirmed: Field required",
  );
  assert.equal(extractErrorMessage(null, "HTTP 500"), "HTTP 500");
});

test("formatApiErrorForUser handles 400, 404, 409, 413, 422, 503 and network errors", () => {
  assert.match(formatApiErrorForUser(new ApiError(400, "Bad ID")), /Invalid request \(400\)/);
  assert.match(formatApiErrorForUser(new ApiError(404, "Missing job")), /Not found \(404\)/);
  assert.match(formatApiErrorForUser(new ApiError(409, "Archived profile")), /Action conflict \(409\)/);
  assert.match(formatApiErrorForUser(new ApiError(413, "Too large")), /Upload too large \(413\)/);
  assert.match(formatApiErrorForUser(new ApiError(422, "Missing consent")), /Validation failed \(422\)/);
  assert.match(formatApiErrorForUser(new ApiError(503, "Engine not ready")), /Engine unavailable \(503\)/);
  assert.match(formatApiErrorForUser(new ApiError(0, "ECONNREFUSED", true)), /Cannot reach the Personal Voice Studio backend/);
});

test("API client builds exact Stage 8 endpoints and propagates HTTP 422 / 503 errors", async () => {
  const originalFetch = globalThis.fetch;

  const calls: Array<{ url: string; method: string; body?: string }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || "GET";
    const body = typeof init?.body === "string" ? init.body : undefined;
    calls.push({ url, method, body });

    if (url.endsWith("/api/v1/health")) {
      return new Response(
        JSON.stringify({
          status: "ok",
          database: "ok",
          engine_ready: false,
          engine_status: "disabled",
          worker_alive: true,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    if (url.endsWith("/api/v1/engine")) {
      return new Response(
        JSON.stringify({
          ready: true,
          status: "ready",
          error_message: null,
          load_duration_seconds: 12.4,
          frozen_config: { model_name: "SPRING_F5", cfg_strength: 2.0 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    if (url.endsWith("/api/v1/profiles") && method === "POST") {
      return new Response(
        JSON.stringify({ detail: "Explicit voice-owner consent confirmation is required to create a voice profile." }),
        { status: 422, headers: { "content-type": "application/json" } },
      );
    }

    if (url.endsWith("/api/v1/jobs") && method === "POST") {
      return new Response(JSON.stringify({ detail: "Voice engine is not ready" }), {
        status: 503,
        headers: { "content-type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ detail: "Not found" }), {
      status: 404,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const health = await getHealth("http://127.0.0.1:8000");
    assert.equal(health.engine_ready, false);

    const eng = await getEngineStatus("http://127.0.0.1:8000");
    assert.equal(eng.ready, true);
    assert.equal(eng.frozen_config.cfg_strength, 2.0);

    await assert.rejects(
      () =>
        createProfile(
          { display_name: "Brother", owner_label: "Brother", consent_confirmed: false },
          "http://127.0.0.1:8000",
        ),
      (err: unknown) => err instanceof ApiError && err.status === 422,
    );

    await assert.rejects(
      () =>
        submitGenerationJob(
          { project_id: "prj_1", script_id: "scr_1", profile_id: "vp_1", language: "te" },
          "http://127.0.0.1:8000",
        ),
      (err: unknown) => err instanceof ApiError && err.status === 503,
    );

    assert.equal(
      getSegmentAudioUrl("job_123", 2, "http://127.0.0.1:8000"),
      "http://127.0.0.1:8000/api/v1/audio/jobs/job_123/segments/2",
    );
    assert.equal(
      getJobExportUrl("job_123", "mp3", "http://127.0.0.1:8000"),
      "http://127.0.0.1:8000/api/v1/audio/jobs/job_123/mp3",
    );
    assert.equal(calls.length, 4);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("deriveConnectionState distinguishes offline, model loading, ready, and engine error", () => {
  assert.equal(deriveConnectionState(false, null, null), "offline");
  assert.equal(
    deriveConnectionState(
      true,
      { ready: false, status: "initializing", error_message: null, load_duration_seconds: null, frozen_config: {} as never },
      { status: "ok", database: "ok", engine_ready: false, engine_status: "initializing", worker_alive: true },
    ),
    "loading_model",
  );
  assert.equal(
    deriveConnectionState(
      true,
      { ready: true, status: "ready", error_message: null, load_duration_seconds: 15.2, frozen_config: {} as never },
      { status: "ok", database: "ok", engine_ready: true, engine_status: "ready", worker_alive: true },
    ),
    "ready",
  );
  assert.equal(
    deriveConnectionState(
      true,
      { ready: false, status: "error", error_message: "Checkpoint missing", load_duration_seconds: null, frozen_config: {} as never },
      { status: "ok", database: "ok", engine_ready: false, engine_status: "error", worker_alive: true },
    ),
    "error",
  );
});
