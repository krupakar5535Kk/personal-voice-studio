"use client";

import React from "react";

interface StatusBadgeProps {
  status: string;
  label?: string;
}

export function StatusBadge({ status, label }: StatusBadgeProps) {
  const normalized = status.toLowerCase();
  let tone = "badge-muted";

  if (
    normalized === "completed" ||
    normalized === "ready" ||
    normalized === "active" ||
    normalized === "valid" ||
    normalized === "ok"
  ) {
    tone = "badge-success";
  } else if (
    normalized === "running" ||
    normalized === "processing" ||
    normalized === "queued" ||
    normalized === "claimed"
  ) {
    tone = "badge-info";
  } else if (normalized === "pending" || normalized === "partial_failed" || normalized === "cancelled") {
    tone = "badge-warn";
  } else if (normalized === "failed" || normalized === "error" || normalized === "unavailable") {
    tone = "badge-danger";
  }

  return <span className={`badge ${tone}`}>{label || status}</span>;
}
