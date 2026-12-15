"use client";

import { useState, useEffect } from "react";
import { ShieldCheck, Lock, Radio, Layers, Gauge, ShieldBan } from "lucide-react";
import { Button, Input, Skeleton, ThemeToggle, BrandLogo } from "@/shared/components";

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
      } catch {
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
    } catch {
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
    } catch {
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
      <div className="min-h-screen flex items-center justify-center lg:justify-start glass-stage px-6 sm:px-12 lg:pl-28 xl:pl-40">
        <div className="w-full max-w-[400px] glass-modal rounded-3xl p-8 flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <Skeleton className="size-11 rounded-2xl" />
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center lg:justify-between glass-stage relative overflow-hidden px-6 sm:px-12 md:px-16 lg:px-24 xl:px-36 2xl:px-44 py-12 gap-12">
      <div className="landing-grid absolute inset-0 pointer-events-none" aria-hidden="true" />
      <div className="fixed top-5 right-5 z-20">
        <ThemeToggle variant="card" />
      </div>

      <div className="relative z-10 w-full max-w-[410px] text-left scale-in">
        <div className="mb-7 space-y-2.5">
          <div className="flex items-center gap-3">
            {is2faPending ? (
              <div className="size-11 rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-[0_10px_28px_-6px_rgba(229,106,74,0.55)] ring-1 ring-white/25 flex items-center justify-center text-white shrink-0">
                <ShieldCheck className="size-5" />
              </div>
            ) : (
              <BrandLogo size={44} />
            )}
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full glass-pill text-[10px] font-semibold uppercase tracking-wider text-primary">
              <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
              AI Gateway
            </span>
          </div>
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-text-main">JakyRouter</h1>
            <p className="text-xs sm:text-sm text-text-muted mt-1">
              {mustChange
                ? "Perbarui password default sebelum lanjut"
                : is2faPending
                ? "Konfirmasi otorisasi 2FA"
                : "Autentikasi panel kendali gateway"}
            </p>
          </div>
        </div>

        <div className="glass-modal rounded-3xl p-7 sm:p-8 flex flex-col gap-5">
          {mustChange ? (
            <form onSubmit={handleSetNewPassword} className="flex flex-col gap-4">
              <div className="px-4 py-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-600 dark:text-amber-300 leading-relaxed">
                Atur password baru sebelum mengakses dashboard dari jarak jauh.
              </div>
              <Input
                label="Password Baru"
                type="password"
                placeholder="Masukkan password baru"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                error={error}
                required
                autoFocus
              />
              <Button type="submit" variant="primary" size="lg" fullWidth loading={loading} disabled={!newPassword}>
                Simpan &amp; Masuk
              </Button>
            </form>
          ) : is2faPending ? (
            <div className="flex flex-col gap-4">
              <div className="glass-subcard rounded-2xl p-4 flex flex-col gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="size-2.5 rounded-full bg-emerald-500 animate-ping" />
                  <span className="text-xs font-semibold text-text-main">Menunggu Persetujuan</span>
                </div>
                <p className="text-xs text-text-muted leading-relaxed">
                  Permintaan akses telah dikirim dan sedang menunggu otorisasi dari pemilik sistem.
                </p>
              </div>

              {error && <p className="text-xs text-rose-500">{error}</p>}

              <Button
                type="button"
                variant="secondary"
                size="md"
                fullWidth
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
                <Button type="button" variant="primary" size="lg" fullWidth onClick={handleSamlLogin}>
                  {samlLoginLabel}
                </Button>
              )}

              {oidcAvailable && (
                <Button type="button" variant="primary" size="lg" fullWidth onClick={handleOidcLogin}>
                  {oidcLoginLabel}
                </Button>
              )}

              {ssoAvailable && passwordAvailable && (
                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-border/60" />
                  <span className="text-[10px] uppercase tracking-wider text-text-muted">atau</span>
                  <div className="h-px flex-1 bg-border/60" />
                </div>
              )}

              {passwordAvailable ? (
                <form onSubmit={handleLogin} className="flex flex-col gap-5">
                  <div className="flex flex-col gap-2">
                    <Input
                      label="Password"
                      type="password"
                      placeholder="Masukkan password gateway"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      error={error}
                      required
                      autoFocus={!oidcAvailable}
                    />
                    {retryAfter > 0 && (
                      <p className="text-xs text-amber-500 flex items-center gap-1.5">
                        <Lock className="size-3.5" />
                        Terkunci. Coba lagi dalam <span className="font-mono font-semibold">{retryAfter}s</span>.
                      </p>
                    )}
                    {resetHint && (
                      <p className="text-[11px] text-text-muted">
                        Reset via <code className="px-1.5 py-0.5 rounded glass-pill font-mono">INITIAL_PASSWORD</code> environment variable.
                      </p>
                    )}
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    fullWidth
                    loading={loading}
                    disabled={retryAfter > 0}
                  >
                    {retryAfter > 0 ? `Tunggu ${retryAfter}s` : "Masuk"}
                  </Button>
                </form>
              ) : (
                error && <p className="text-xs text-rose-500">{error}</p>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="hidden lg:flex relative z-10 flex-col gap-4 w-full max-w-[420px] xl:max-w-[460px] select-none">
        <div className="glass-card rounded-3xl p-5 flex items-start gap-4 translate-x-6">
          <div className="size-10 rounded-2xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
            <Layers className="size-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text-main">Unified Multi-Provider Mesh</p>
            <p className="text-xs text-text-muted mt-1 leading-relaxed">
              Route OpenAI, Claude, Gemini, Codex, and custom endpoints behind one resilient gateway.
            </p>
          </div>
        </div>

        <div className="glass-card rounded-3xl p-5 flex items-start gap-4 -translate-x-4">
          <div className="size-10 rounded-2xl bg-emerald-500/14 text-emerald-500 flex items-center justify-center shrink-0">
            <Gauge className="size-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text-main">Live Quota &amp; Auto-Failover</p>
            <p className="text-xs text-text-muted mt-1 leading-relaxed">
              Track per-account rate limits, auto-recover 429 windows, and balance traffic seamlessly.
            </p>
          </div>
        </div>

        <div className="glass-card rounded-3xl p-5 flex items-start gap-4 translate-x-10">
          <div className="size-10 rounded-2xl bg-sky-500/14 text-sky-500 flex items-center justify-center shrink-0">
            <ShieldBan className="size-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text-main">WAF &amp; Edge IP Guard</p>
            <p className="text-xs text-text-muted mt-1 leading-relaxed">
              Monitor API clients and web visitors in real time with GeoIP inspection and scoped rules.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
