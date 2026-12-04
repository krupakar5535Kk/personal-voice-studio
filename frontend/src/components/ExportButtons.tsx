"use client";

import React, { useState } from "react";
import { Download } from "lucide-react";
import { downloadAudioExportWithProgress, formatApiErrorForUser } from "@/lib/api";
import { isCloudMode } from "@/lib/supabaseClient";
import { formatBytes } from "@/lib/format";
import type { GeneratedAudioOut } from "@/types/api";

interface ExportButtonsProps {
  jobId: string;
  generatedAudio: GeneratedAudioOut | null;
}

export function ExportButtons({ jobId, generatedAudio }: ExportButtonsProps) {
  const [downloadingFormat, setDownloadingFormat] = useState<"wav" | "mp3" | "srt" | null>(null);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!generatedAudio) {
    return (
      <div className="field-hint">
        WAV, MP3, and SRT export artifacts will become available here once stitching completes.
      </div>
    );
  }

  const handleDownload = async (format: "wav" | "mp3" | "srt") => {
    setDownloadingFormat(format);
    setProgressText("Starting download...");
    setError(null);
    try {
      const { blob, filename } = await downloadAudioExportWithProgress(jobId, format, (pct, loaded) => {
        setProgressText(
          pct !== null ? `${format.toUpperCase()} ${pct}% (${formatBytes(loaded)})` : `${formatBytes(loaded)}`,
        );
      });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setProgressText(`Saved ${filename} (${formatBytes(blob.size)})`);
    } catch (err) {
      setError(formatApiErrorForUser(err));
      setProgressText(null);
    } finally {
      setDownloadingFormat(null);
    }
  };

  const cloud = isCloudMode();
  const wavAvailable = !cloud || Boolean(generatedAudio.storage_wav_path);
  const mp3Available = !cloud || Boolean(generatedAudio.storage_mp3_path);
  const srtAvailable = !cloud || Boolean(generatedAudio.storage_srt_path);

  return (
    <div className="stack-sm">
      <div className="row-wrap">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={downloadingFormat !== null || !wavAvailable}
          title={!wavAvailable ? "WAV > 45 MiB is archived locally on the Mac worker" : undefined}
          onClick={() => void handleDownload("wav")}
        >
          <Download size={14} />
          <span>
            {downloadingFormat === "wav"
              ? "Downloading WAV..."
              : wavAvailable
                ? "Download WAV (24 kHz PCM16)"
                : "WAV Archived on Mac (>45 MiB)"}
          </span>
        </button>

        <button
          type="button"
          className="btn btn-sm"
          disabled={downloadingFormat !== null || !mp3Available}
          onClick={() => void handleDownload("mp3")}
        >
          <Download size={14} />
          <span>{downloadingFormat === "mp3" ? "Downloading MP3..." : "Download MP3 (192 kbps)"}</span>
        </button>

        <button
          type="button"
          className="btn btn-sm"
          disabled={downloadingFormat !== null || !srtAvailable}
          onClick={() => void handleDownload("srt")}
        >
          <Download size={14} />
          <span>{downloadingFormat === "srt" ? "Downloading SRT..." : "Download Subtitles (.srt)"}</span>
        </button>
      </div>

      {progressText ? <div className="field-hint">{progressText}</div> : null}
      {error ? (
        <div className="alert alert-error" style={{ padding: "8px 10px", fontSize: "0.82rem" }}>
          {error}
        </div>
      ) : null}
    </div>
  );
}
