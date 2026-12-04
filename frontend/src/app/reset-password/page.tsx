"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { useStudio } from "@/context/StudioContext";

export default function ResetPasswordPage() {
  const router = useRouter();
  const { cloudMode, user, updatePassword } = useStudio();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      await updatePassword(newPassword);
      setDone(true);
      window.setTimeout(() => router.replace("/"), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update password.");
    } finally {
      setSubmitting(false);
    }
  }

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
      <section
        className="card"
        style={{
          width: "100%",
          maxWidth: "420px",
          padding: "2rem",
          display: "flex",
          flexDirection: "column",
          gap: "1rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <KeyRound size={22} />
          <h1 style={{ fontSize: "1.15rem", fontWeight: 700, margin: 0 }}>Set New Password</h1>
        </div>

        {!cloudMode ? (
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
            Password reset is only used in cloud mode. <Link href="/">Return to Studio</Link>
          </p>
        ) : !user ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", margin: 0 }}>
              Open the password reset link from your email to establish a recovery session, or sign
              in directly.
            </p>
            <Link href="/login" className="btn btn-primary">
              Go to Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {error && (
              <div className="alert-banner alert-danger" role="alert">
                {error}
              </div>
            )}
            {done && (
              <div className="alert-banner alert-success" role="status">
                Password updated. Redirecting to studio...
              </div>
            )}
            <div className="field">
              <label className="label" htmlFor="new-password">
                New Password
              </label>
              <input
                id="new-password"
                type="password"
                required
                minLength={8}
                className="input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="confirm-password">
                Confirm Password
              </label>
              <input
                id="confirm-password"
                type="password"
                required
                minLength={8}
                className="input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={submitting || done}>
              {submitting ? "Updating..." : "Update Password"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
