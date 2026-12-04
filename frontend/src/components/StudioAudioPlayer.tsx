"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import { formatDuration } from "@/lib/format";

interface StudioAudioPlayerProps {
  src: string;
  title: string;
  subtitle?: string;
  profileName?: string;
  recordingLabel?: string;
  compact?: boolean;
  onClose?: () => void;
}

function buildDeterministicBars(seedText: string, count = 48): number[] {
  let seed = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    seed ^= seedText.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i += 1) {
    seed = Math.imul(seed ^ (i + 17), 1664525) + 1013904223;
    const norm = Math.abs(seed % 100) / 100;
    bars.push(22 + Math.round(norm * 78));
  }
  return bars;
}

export function StudioAudioPlayer({
  src,
  title,
  subtitle,
  profileName,
  recordingLabel,
  compact = false,
  onClose,
}: StudioAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const bars = useMemo(() => buildDeterministicBars(`${src}:${title}`, compact ? 36 : 56), [src, title, compact]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setLoadError(null);
    audio.load();
  }, [src]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : volume;
  }, [volume, muted]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    setLoadError(null);
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      try {
        await audio.play();
        setPlaying(true);
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? `Audio playback failed: ${err.message}`
            : "Unable to play this audio artifact from the backend.",
        );
      }
    }
  };

  const handleSeek = (nextTime: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(nextTime)) return;
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const activeBarsCount = Math.round(progressRatio * bars.length);

  return (
    <div className={compact ? "stack-sm" : "player-shell"}>
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onEnded={() => setPlaying(false)}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
        onError={() => setLoadError("Backend returned an error loading this audio stream (check job status or file presence).")}
      />

      <div className="row-between">
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: compact ? "0.86rem" : "0.95rem" }}>{title}</div>
          <div className="field-hint row-wrap" style={{ gap: 8 }}>
            {subtitle ? <span>{subtitle}</span> : null}
            {profileName ? <span className="badge badge-info">Voice: {profileName}</span> : null}
            {recordingLabel ? <span className="badge badge-muted">Ref: {recordingLabel}</span> : null}
          </div>
        </div>
        {onClose ? (
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close audio player">
            <X size={15} />
          </button>
        ) : null}
      </div>

      {!compact ? (
        <div
          className="waveform-bars"
          role="slider"
          aria-label="Audio waveform seek bar"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={(e) => {
            if (duration <= 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            handleSeek(ratio * duration);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") handleSeek(Math.min(duration, currentTime + 5));
            if (e.key === "ArrowLeft") handleSeek(Math.max(0, currentTime - 5));
          }}
        >
          {bars.map((heightPct, idx) => (
            <div
              key={idx}
              className={`waveform-bar ${idx < activeBarsCount ? "played" : ""}`}
              style={{ height: `${heightPct}%` }}
            />
          ))}
        </div>
      ) : null}

      <div className="row-wrap" style={{ gap: 12 }}>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void togglePlay()}>
          {playing ? <Pause size={15} /> : <Play size={15} />}
          <span>{playing ? "Pause" : "Play"}</span>
        </button>

        <span className="mono" style={{ fontSize: "0.8rem", minWidth: 92 }}>
          {formatDuration(currentTime)} / {formatDuration(duration)}
        </span>

        <input
          type="range"
          min={0}
          max={duration > 0 ? duration : 0}
          step={0.1}
          value={Math.min(currentTime, duration || 0)}
          onChange={(e) => handleSeek(Number(e.target.value))}
          aria-label="Seek audio position"
          style={{ flex: 1, minWidth: 120 }}
        />

        <div className="row-wrap" style={{ gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? "Unmute audio" : "Mute audio"}
          >
            {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => {
              const v = Number(e.target.value);
              setVolume(v);
              setMuted(v === 0);
            }}
            aria-label="Volume"
            style={{ width: 82 }}
          />
        </div>
      </div>

      {loadError ? (
        <div className="alert alert-error" style={{ padding: "8px 10px", fontSize: "0.8rem" }}>
          {loadError}
        </div>
      ) : null}
    </div>
  );
}
