"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Info, Loader2 } from "lucide-react";

export function LoadingState({ message = "Loading workspace data..." }: { message?: string }) {
  return (
    <div className="panel row-wrap" role="status" aria-live="polite">
      <Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} />
      <span className="panel-desc" style={{ margin: 0 }}>
        {message}
      </span>
    </div>
  );
}

export function ErrorBanner({
  title = "Action Failed",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="alert alert-error" role="alert">
      <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
      <div style={{ flex: 1 }}>
        <strong>{title}: </strong>
        <span>{message}</span>
      </div>
      {onRetry ? (
        <button type="button" className="btn btn-sm" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function SuccessBanner({ message }: { message: string }) {
  return (
    <div className="alert alert-success" role="status">
      <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
      <span>{message}</span>
    </div>
  );
}

export function InfoBanner({ message }: { message: string }) {
  return (
    <div className="alert alert-info">
      <Info size={18} style={{ flexShrink: 0, marginTop: 2 }} />
      <span>{message}</span>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="panel-elevated stack-sm" style={{ alignItems: "flex-start" }}>
      <div style={{ fontWeight: 700 }}>{title}</div>
      <div className="panel-desc" style={{ margin: 0 }}>
        {description}
      </div>
      {action ? <div style={{ marginTop: 6 }}>{action}</div> : null}
    </div>
  );
}
