"use client";

import { useState, useEffect } from "react";
import { Button, Input } from "@/shared/components";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [resetHint, setResetHint] = useState("");
  const [retryAfter, setRetryAfter] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasPassword, setHasPassword] = useState(null);
  const [authMode, setAuthMode] = useState("password");
  const [ssoType, setSsoType] = useState("oidc");
  const [oidcConfigured, setOidcConfigured] = useState(false);
  const [oidcLoginLabel, setOidcLoginLabel] = useState("Sign in with OIDC");
  const [samlConfigured, setSamlConfigured] = useState(false);
  const [samlLoginLabel, setSamlLoginLabel] = useState("Sign in with SAML SSO");
  const [mustChange, setMustChange] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [is2faPending, setIs2faPending] = useState(false);
  const [challengeId, setChallengeId] = useState("");

  useEffect(() => {
    if (retryAfter <= 0) return;
    const id = setInterval(() => setRetryAfter((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [retryAfter]);

  useEffect(() => {
    async function checkAuth() {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const baseUrl = typeof window !== "undefined" ? window.location.origin : "";

      try {
        const res = await fetch(`${baseUrl}/api/auth/status`, {
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          const data = await res.json();
          if (data.authenticated === true || data.requireLogin === false) {
            window.location.assign("/dashboard");
            return;
          }
          setHasPassword(!!data.hasPassword);
          setAuthMode(data.authMode || "password");
          setSsoType(data.ssoType || "oidc");
          setOidcConfigured(data.oidcConfigured === true);
          setOidcLoginLabel(data.oidcLoginLabel || "Sign in with OIDC");
          setSamlConfigured(data.samlConfigured === true);
          setSamlLoginLabel(data.samlLoginLabel || "Sign in with SAML SSO");
        } else {
          setHasPassword(true);
        }
      } catch (err) {
        clearTimeout(timeoutId);
        setHasPassword(true);
      }
    }
    checkAuth();
  }, []);

  useEffect(() => {
    if (!is2faPending || !challengeId) return;

    let active = true;
    const pollInterval = setInterval(async () => {
      try {
        const res = await fetch(`/api/auth/2fa-status?challengeId=${encodeURIComponent(challengeId)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;

        if (data.authenticated) {
          clearInterval(pollInterval);
          window.location.assign("/dashboard");
        } else if (data.rejected) {
          clearInterval(pollInterval);
          setError("Akses masuk tidak diizinkan.");
          setIs2faPending(false);
        } else if (data.expired) {
          clearInterval(pollInterval);
          setError("Sesi telah berakhir. Silakan coba kembali.");
          setIs2faPending(false);
        }
      } catch {}
    }, 1500);

    return () => {
      active = false;
      clearInterval(pollInterval);
    };
  }, [is2faPending, challengeId]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setResetHint("");

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.mustChangePassword) {
          setMustChange(true);
          return;
        }
        if (data.requires2fa) {
          setChallengeId(data.challengeId);
          setIs2faPending(true);
          return;
        }
        window.location.assign("/dashboard");
      } else {
        const data = await res.json();
        setError(data.error || "Password tidak valid");
        if (data.resetHint) setResetHint(data.resetHint);
        if (data.retryAfter) setRetryAfter(Number(data.retryAfter));
      }
    } catch (err) {
      setError("Terjadi kesalahan koneksi.");
    } finally {
      setLoading(false);
    }
  };

  const handleSetNewPassword = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: password, newPassword }),
      });
      if (res.ok) {
        window.location.assign("/dashboard");
      } else {
        const data = await res.json();
        setError(data.error || "Gagal mengubah password");
      }
    } catch (err) {
      setError("Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  };

  const handleOidcLogin = () => {
    window.location.href = "/api/auth/oidc/start";
  };

  const handleSamlLogin = () => {
    window.location.href = "/api/auth/saml/start";
  };

  const isSsoEnabled = ["sso", "oidc", "saml", "both"].includes(authMode);
  const activeSsoType = ssoType || (authMode === "saml" ? "saml" : "oidc");

  const samlAvailable = isSsoEnabled && activeSsoType === "saml" && samlConfigured;
  const oidcAvailable = isSsoEnabled && activeSsoType === "oidc" && oidcConfigured;
  const ssoAvailable = samlAvailable || oidcAvailable;
  const passwordAvailable = authMode === "password" || authMode === "both" || !ssoAvailable;

  if (hasPassword === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg">
        <div className="flex flex-col items-center gap-3">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-primary border-t-transparent" />
          <span className="text-xs text-text-muted">Memuat...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center lg:justify-start bg-bg relative overflow-y-auto px-6 sm:px-12 md:px-16 lg:pl-28 xl:pl-36 2xl:pl-48 py-10 sm:py-16">
      <div className="landing-grid absolute inset-0 pointer-events-none opacity-40" aria-hidden="true" />
      <div className="relative z-10 w-full max-w-sm text-left">
        <div className="mb-7">
          <div className="flex items-center gap-2.5 mb-2.5">
            <img src="/favicon.svg" alt="JakyRouter Icon" className="w-6 h-6 rounded-md shadow-sm" />
            <span className="px-2 py-0.5 rounded text-[10px] font-semibold tracking-wider uppercase bg-primary/10 text-primary border border-primary/20">
              Gateway
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-text">JakyRouter</h1>
          <p className="text-xs text-text-muted mt-1">
            {is2faPending ? "Konfirmasi Akses" : "Autentikasi Gateway"}
          </p>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card/70 backdrop-blur-xl p-7 shadow-xl shadow-black/5">
          {mustChange ? (
            <form onSubmit={handleSetNewPassword} className="flex flex-col gap-4">
              <p className="text-xs text-amber-500">
                Atur password baru sebelum mengakses dashboard dari jarak jauh.
              </p>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-text-muted">Password Baru</label>
                <Input
                  type="password"
                  placeholder="Masukkan password baru"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  autoFocus
                />
                {error && <p className="text-xs text-red-500">{error}</p>}
              </div>
              <Button type="submit" variant="primary" className="w-full text-xs py-2" loading={loading} disabled={!newPassword}>
                Simpan &amp; Masuk
              </Button>
            </form>
          ) : is2faPending ? (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                <span className="text-xs font-medium text-text">Menunggu Persetujuan</span>
              </div>

              <p className="text-xs text-text-muted leading-relaxed">
                Permintaan akses sedang menunggu otorisasi dari pemilik sistem.
              </p>

              {error && <p className="text-xs text-red-500">{error}</p>}

              <Button
                type="button"
                variant="secondary"
                className="w-full text-xs mt-2"
                onClick={() => {
                  setIs2faPending(false);
                  setError("");
                }}
              >
                Batalkan
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {samlAvailable && (
                <Button type="button" variant="primary" className="w-full text-xs" onClick={handleSamlLogin}>
                  {samlLoginLabel}
                </Button>
              )}

              {oidcAvailable && (
                <Button type="button" variant="primary" className="w-full text-xs" onClick={handleOidcLogin}>
                  {oidcLoginLabel}
                </Button>
              )}

              {ssoAvailable && passwordAvailable && <div className="h-px bg-border/60" />}

              {passwordAvailable ? (
                <form onSubmit={handleLogin} className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-text-muted">Password</label>
                    <Input
                      type="password"
                      placeholder="Masukkan password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoFocus={!oidcAvailable}
                    />
                    {error && <p className="text-xs text-red-500">{error}</p>}
                    {retryAfter > 0 && (
                      <p className="text-xs text-amber-500">
                        Terkunci. Coba lagi dalam <span className="font-mono">{retryAfter}s</span>.
                      </p>
                    )}
                    {resetHint && (
                      <p className="text-xs text-text-muted">
                        Reset via INITIAL_PASSWORD environment variable.
                      </p>
                    )}
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    className="w-full text-xs py-2"
                    loading={loading}
                    disabled={retryAfter > 0}
                  >
                    {retryAfter > 0 ? `Tunggu ${retryAfter}s` : "Masuk"}
                  </Button>
                </form>
              ) : (
                error && <p className="text-xs text-red-500">{error}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
