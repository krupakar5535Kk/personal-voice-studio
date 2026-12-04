import test from "node:test";
import assert from "node:assert/strict";
import { chunkScriptText, cleanScriptText } from "../chunker.ts";
import { deriveConnectionState } from "../connection.ts";
import { getSupabaseConfig, isCloudMode } from "../supabaseClient.ts";
import {
  buildOwnerStoragePath,
  CloudApiError,
  MAX_CLOUD_UPLOAD_BYTES,
  sanitizeStorageFilename,
  validateCloudAudioFile,
} from "../supabaseCloud.ts";

test("chunkScriptText splits paragraphs and sentences within maxChars", () => {
  const p1 = "First sentence here. Second sentence here. Third sentence here.";
  const p2 = "నమస్కారం. ఇది తెలుగు పరీక్ష వాక్యం.";
  const chunks = chunkScriptText(`${p1}\n\n${p2}`, 300);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0], p1);
  assert.equal(chunks[1], p2);

  const longSentence = Array.from({ length: 80 }, () => "word").join(" ") + ".";
  const splitLong = chunkScriptText(longSentence, 300);
  assert.ok(splitLong.length >= 2);
  for (const c of splitLong) {
    assert.ok(c.length <= 300);
  }

  assert.throws(() => chunkScriptText("", 500), /empty/i);
  assert.throws(() => chunkScriptText("hello", 200), /300 and 2000/);
});

test("cleanScriptText normalizes quotes, whitespace, and punctuation", () => {
  const { cleaned_text } = cleanScriptText("  “Hello”   world \u00a0\n\n\nNext line  ", "natural_punctuation");
  assert.equal(cleaned_text, '"Hello" world\n\nNext line.');
});

test("getSupabaseConfig rejects server secret keys in browser env", () => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  try {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    assert.equal(isCloudMode(), false);

    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_secret_forbidden";
    assert.throws(() => getSupabaseConfig(), /secret key/i);

    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_valid_test";
    assert.equal(isCloudMode(), true);
  } finally {
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevKey;
  }
});

test("validateCloudAudioFile enforces 45 MiB cloud storage cap", () => {
  const smallFile = new File([new Uint8Array(1024)], "sample.wav", { type: "audio/wav" });
  validateCloudAudioFile(smallFile);

  const emptyFile = new File([], "empty.wav", { type: "audio/wav" });
  assert.throws(
    () => validateCloudAudioFile(emptyFile),
    (err: unknown) => err instanceof CloudApiError && err.status === 400,
  );

  const oversized = { size: MAX_CLOUD_UPLOAD_BYTES + 1, name: "big.wav" } as File;
  assert.throws(
    () => validateCloudAudioFile(oversized),
    (err: unknown) => err instanceof CloudApiError && err.status === 413,
  );
});

test("buildOwnerStoragePath sanitizes filenames and prevents path traversal", () => {
  assert.equal(sanitizeStorageFilename("../../etc/passwd?foo#bar.wav"), "passwd_foo_bar.wav");
  const ownerId = "00000000-0000-0000-0000-000000000001";
  const path = buildOwnerStoragePath(ownerId, "vp_123", "../weird name (1).wav");
  assert.ok(path.startsWith(`${ownerId}/vp_123/`));
  assert.ok(!path.includes(".."));
  assert.ok(!path.includes("?"));
  assert.ok(!path.includes("#"));
});

test("deriveConnectionState maps worker states accurately", () => {
  assert.equal(
    deriveConnectionState(
      true,
      { ready: false, status: "offline", error_message: null, load_duration_seconds: null, frozen_config: {} as never },
      { status: "ok", database: "ok", engine_ready: false, engine_status: "offline", worker_alive: false },
    ),
    "offline",
  );
  assert.equal(
    deriveConnectionState(
      true,
      { ready: false, status: "reconnecting", error_message: null, load_duration_seconds: null, frozen_config: {} as never },
      { status: "ok", database: "ok", engine_ready: false, engine_status: "reconnecting", worker_alive: true },
    ),
    "reconnecting",
  );
  assert.equal(
    deriveConnectionState(
      true,
      { ready: true, status: "processing", error_message: null, load_duration_seconds: null, frozen_config: {} as never },
      { status: "ok", database: "ok", engine_ready: true, engine_status: "processing", worker_alive: true },
    ),
    "processing",
  );
  assert.equal(
    deriveConnectionState(
      true,
      { ready: true, status: "ready", error_message: null, load_duration_seconds: null, frozen_config: {} as never },
      { status: "ok", database: "ok", engine_ready: true, engine_status: "ready", worker_alive: true },
    ),
    "ready",
  );
});
