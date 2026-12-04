"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Lock, Mail, Sparkles } from "lucide-react";
import { useStudio } from "@/context/StudioContext";

export default function LoginPage() {
  const router = useRouter();
  const { cloudMode, authLoading, user, signIn, requestPasswordReset } = useStudio();

  const [mode, setMode] = useState<"signin" | "reset">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!cloudMode) {
      router.replace("/");
      return;
    }
    if (!authLoading && user) {
      router.replace("/");
    }
  }, [authLoading, cloudMode, router, user]);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim() || !password) {
      setError("Enter both your authorized email address and password.");
      return;
    }
    setSubmitting(true);
    try {
      await signIn(email, password);
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetRequest(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError("Enter your authorized email address to receive a password reset link.");
      return;
    }
    setSubmitting(true);
    try {
      await requestPasswordReset(email);
      setNotice(
        "If that email is one of the authorized studio accounts, a password reset link has been sent.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to send password reset email.");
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
          gap: "1.25rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              background: "var(--accent-soft)",
              color: "var(--accent)",
              display: "grid",
              placeItems: "center",
            }}
          >
            <Sparkles size={20} />
          </div>
          <div>
            <h1 style={{ fontSize: "1.2rem", fontWeight: 700, margin: 0 }}>
              Personal Voice Studio
            </h1>
            <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", margin: 0 }}>
              Private Studio Access Only
            </p>
          </div>
        </div>

        {error && (
          <div className="alert-banner alert-danger" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="alert-banner alert-success" role="status">
            {notice}
          </div>
        )}

        {mode === "signin" ? (
          <form onSubmit={handleSignIn} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div className="field">
              <label className="label" htmlFor="login-email">
                Email Address
              </label>
              <div style={{ position: "relative" }}>
                <Mail
                  size={16}
                  style={{
                    position: "absolute",
                    left: "0.75rem",
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--text-muted)",
                  }}
                />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  className="input"
                  style={{ paddingLeft: "2.25rem" }}
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label className="label" htmlFor="login-password">
                Password
              </label>
              <div style={{ position: "relative" }}>
                <Lock
                  size={16}
                  style={{
                    position: "absolute",
                    left: "0.75rem",
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--text-muted)",
                  }}
                />
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  className="input"
                  style={{ paddingLeft: "2.25rem" }}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Signing in..." : "Sign In"}
            </button>

            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: "0.84rem" }}
              onClick={() => {
                setError(null);
                setNotice(null);
                setMode("reset");
              }}
            >
              Forgot password?
            </button>
          </form>
        ) : (
          <form
            onSubmit={handleResetRequest}
            style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            <div className="field">
              <label className="label" htmlFor="reset-email">
                Authorized Email Address
              </label>
              <div style={{ position: "relative" }}>
                <KeyRound
                  size={16}
                  style={{
                    position: "absolute",
                    left: "0.75rem",
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--text-muted)",
                  }}
                />
                <input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  required
                  className="input"
                  style={{ paddingLeft: "2.25rem" }}
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Sending link..." : "Send Password Reset Email"}
            </button>

            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: "0.84rem" }}
              onClick={() => {
                setError(null);
                setNotice(null);
                setMode("signin");
              }}
            >
              Back to Sign In
            </button>
          </form>
        )}

        <p
          style={{
            margin: 0,
            fontSize: "0.76rem",
            color: "var(--text-muted)",
            borderTop: "1px solid var(--border-subtle)",
            paddingTop: "0.85rem",
          }}
        >
          Public registration is disabled. Access is restricted to pre-provisioned studio accounts.
        </p>
      </section>
    </main>
  );
}
