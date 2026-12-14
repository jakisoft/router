"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import PropTypes from "prop-types";
import { Copy, Check, Pencil, Code2, Eye, EyeOff, Trash2, KeyRound } from "lucide-react";
import { Card, Button, Input, Modal, EndpointPageSkeleton, Toggle, ConfirmModal } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import {
  TUNNEL_BENEFITS,
  TUNNEL_PING_INTERVAL_MS,
  TUNNEL_PING_MAX_MS,
  STATUS_POLL_FAST_MS,
  REACHABLE_MISS_THRESHOLD,
  CLIENT_PING_FAST_MS,
} from "./endpointConstants";
import { clientPingUrl, clientPingAny } from "./endpointPing";
import useSettingsStore from "@/store/settingsStore";
import StatusAlert from "./components/StatusAlert";
import Tooltip from "./components/Tooltip";
import SecurityWarning from "./components/SecurityWarning";
import KeyAccessControls from "./components/KeyAccessControls";
import KeyAccessEditor from "./components/KeyAccessEditor";
import KeyLimitsEditor from "./components/KeyLimitsEditor";

const DEFAULT_KEY_ACCESS = {
  prefixMode: "all",
  prefixes: [],
  modelMode: "all",
  models: [],
};

const DEFAULT_KEY_LIMITS = {
  rpm: null,
  rph: null,
  rpd: null,
  maxConcurrent: null,
  maxRequestsDay: null,
  maxRequestsMonth: null,
  maxRequestsTotal: null,
  maxTokensDay: null,
  maxTokensMonth: null,
  maxTokensTotal: null,
  maxCostDay: null,
  maxCostMonth: null,
  maxCostTotal: null,
  expiresAt: null,
  allowedIps: [],
};
export default function APIPageClient({ machineId }) {
  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyNote, setNewKeyNote] = useState("");
  const [newKeyAccess, setNewKeyAccess] = useState(DEFAULT_KEY_ACCESS);
  const [newKeyLimits, setNewKeyLimits] = useState(DEFAULT_KEY_LIMITS);
  const [showNewKeyLimits, setShowNewKeyLimits] = useState(false);
  const [editingKey, setEditingKey] = useState(null);
  const [editKeyName, setEditKeyName] = useState("");
  const [editKeyNote, setEditKeyNote] = useState("");
  const [savingKeyMeta, setSavingKeyMeta] = useState(false);
  const [snippetKey, setSnippetKey] = useState(null);
  const [snippetLang, setSnippetLang] = useState("curl");
  const [accessOptions, setAccessOptions] = useState({ prefixes: [], modelsByPrefix: {}, allModels: [] });
  const [accessOptionsLoading, setAccessOptionsLoading] = useState(false);
  const [createdKey, setCreatedKey] = useState(null);
  const [confirmState, setConfirmState] = useState(null);

  const [requireApiKey, setRequireApiKey] = useState(false);
  const [requireLogin, setRequireLogin] = useState(true);
  const [hasPassword, setHasPassword] = useState(true);
  const [tunnelDashboardAccess, setTunnelDashboardAccess] = useState(false);

  const [tunnelChecking, setTunnelChecking] = useState(true);
  const [tunnelEnabled, setTunnelEnabled] = useState(false);
  const [tunnelReachable, setTunnelReachable] = useState(false);
  const [tunnelUrl, setTunnelUrl] = useState("");
  const [tunnelPublicUrl, setTunnelPublicUrl] = useState("");
  const [tunnelLoading, setTunnelLoading] = useState(false);
  const [tunnelProgress, setTunnelProgress] = useState("");
  const [tunnelStatus, setTunnelStatus] = useState(null);
  const [showEnableTunnelModal, setShowEnableTunnelModal] = useState(false);
  const [showDisableTunnelModal, setShowDisableTunnelModal] = useState(false);

  const [tsEnabled, setTsEnabled] = useState(false);
  const [tsReachable, setTsReachable] = useState(false);
  const [tsUrl, setTsUrl] = useState("");
  const [tsLoading, setTsLoading] = useState(false);
  const [tsProgress, setTsProgress] = useState("");
  const [tsStatus, setTsStatus] = useState(null);
  const [tsAuthUrl, setTsAuthUrl] = useState("");
  const [tsAuthLabel, setTsAuthLabel] = useState("");
  const [tsInstalled, setTsInstalled] = useState(null);
  const [tsInstalling, setTsInstalling] = useState(false);
  const [tsInstallLog, setTsInstallLog] = useState([]);
  const [tsSudoPassword, setTsSudoPassword] = useState("");
  const [tsConnecting, setTsConnecting] = useState(false);
  const [showTsModal, setShowTsModal] = useState(false);
  const [showDisableTsModal, setShowDisableTsModal] = useState(false);
  const tsLogRef = useRef(null);

  const tunnelMissRef = useRef(0);
  const tsMissRef = useRef(0);
  const tunnelClientReachableRef = useRef(false);
  const tsClientReachableRef = useRef(false);
  const tunnelEverReachableRef = useRef(false);
  const tsEverReachableRef = useRef(false);
  const [tunnelEverReachable, setTunnelEverReachable] = useState(false);
  const [tsEverReachable, setTsEverReachable] = useState(false);

  const [visibleKeys, setVisibleKeys] = useState(new Set());

  const [isRemoteHost, setIsRemoteHost] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined")
      setIsRemoteHost(!["localhost", "127.0.0.1", "::1"].includes(window.location.hostname));
  }, []);

  const { copied, copy } = useCopyToClipboard();

  const isLoginUnsafe = !requireLogin || !hasPassword;
  const unsafeReason = !requireLogin
    ? "Enable \"Require login\" and set a custom password before activating the tunnel."
    : "Change the default dashboard password before activating the tunnel.";

  useEffect(() => {
    if (tsLogRef.current) tsLogRef.current.scrollTop = tsLogRef.current.scrollHeight;
  }, [tsInstallLog]);

  const loadAccessOptions = useCallback(async () => {
    setAccessOptionsLoading(true);
    try {
      const res = await fetch("/api/keys/access-options", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setAccessOptions({
          prefixes: data.prefixes || [],
          modelsByPrefix: data.modelsByPrefix || {},
          allModels: data.allModels || [],
        });
      }
    } catch (error) {
      console.log("Error loading key access options:", error);
    } finally {
      setAccessOptionsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    loadSettings();
    loadAccessOptions();
  }, [loadAccessOptions]);

  useEffect(() => {
    const anyEnabled = tunnelEnabled || tsEnabled;
    if (!anyEnabled) return;
    const tunnelHealthy = !tunnelEnabled || tunnelReachable;
    const tsHealthy = !tsEnabled || tsReachable;
    const allHealthy = tunnelHealthy && tsHealthy;
    const onVisible = () => { if (!document.hidden) syncTunnelStatus(); };
    document.addEventListener("visibilitychange", onVisible);
    if (allHealthy) return () => document.removeEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => { if (!document.hidden) syncTunnelStatus(); }, STATUS_POLL_FAST_MS);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [tunnelEnabled, tsEnabled, tunnelReachable, tsReachable]);

  useEffect(() => {
    const probeBoth = async () => {
      if (document.hidden) return;
      if (tunnelEnabled && (tunnelUrl || tunnelPublicUrl)) {
        const ok = await clientPingAny(tunnelPublicUrl, tunnelUrl);
        tunnelClientReachableRef.current = ok;
        if (ok) { tunnelMissRef.current = 0; setTunnelReachable(true); if (!tunnelEverReachableRef.current) { tunnelEverReachableRef.current = true; setTunnelEverReachable(true); } }
        else { tunnelMissRef.current += 1; if (tunnelMissRef.current >= REACHABLE_MISS_THRESHOLD) setTunnelReachable(false); }
      } else {
        tunnelClientReachableRef.current = false;
      }
      if (tsEnabled && tsUrl) {
        const ok = await clientPingUrl(tsUrl);
        tsClientReachableRef.current = ok;
        if (ok) { tsMissRef.current = 0; setTsReachable(true); if (!tsEverReachableRef.current) { tsEverReachableRef.current = true; setTsEverReachable(true); } }
        else { tsMissRef.current += 1; if (tsMissRef.current >= REACHABLE_MISS_THRESHOLD) setTsReachable(false); }
      } else {
        tsClientReachableRef.current = false;
      }
    };
    const anyEnabled = (tunnelEnabled && (tunnelUrl || tunnelPublicUrl)) || (tsEnabled && tsUrl);
    if (!anyEnabled) return;
    probeBoth();
    const tunnelHealthy = !tunnelEnabled || tunnelReachable;
    const tsHealthy = !tsEnabled || tsReachable;
    if (tunnelHealthy && tsHealthy) return;
    const id = setInterval(probeBoth, CLIENT_PING_FAST_MS);
    return () => clearInterval(id);
  }, [tunnelEnabled, tunnelUrl, tunnelPublicUrl, tsEnabled, tsUrl, tunnelReachable, tsReachable]);

  const updateReachable = useCallback((_unused, clientRef, missRef, setter, everRef, everSetter) => {
    const reachable = clientRef.current;
    if (reachable) {
      missRef.current = 0;
      setter(true);
      if (!everRef.current) {
        everRef.current = true;
        everSetter(true);
      }
    } else {
      missRef.current += 1;
      if (missRef.current >= REACHABLE_MISS_THRESHOLD) setter(false);
    }
  }, []);

  const syncTunnelStatus = async () => {
    try {
      const statusRes = await fetch("/api/tunnel/status", { cache: "no-store" });
      if (!statusRes.ok) return;
      const data = await statusRes.json();
      const tEnabled = data.tunnel?.settingsEnabled ?? data.tunnel?.enabled ?? false;
      const tUrl = data.tunnel?.tunnelUrl || "";
      setTunnelUrl(tUrl);
      setTunnelPublicUrl(data.tunnel?.publicUrl || "");
      setTunnelEnabled(tEnabled);
      updateReachable(null, tunnelClientReachableRef, tunnelMissRef, setTunnelReachable, tunnelEverReachableRef, setTunnelEverReachable);

      const tsEn = data.tailscale?.settingsEnabled ?? data.tailscale?.enabled ?? false;
      const tsUrlVal = data.tailscale?.tunnelUrl || "";
      setTsUrl(tsUrlVal);
      setTsEnabled(tsEn);
      updateReachable(null, tsClientReachableRef, tsMissRef, setTsReachable, tsEverReachableRef, setTsEverReachable);
    } catch {  }
  };

  const loadSettings = async () => {
    setTunnelChecking(true);
    try {
      const [settingsData, statusRes] = await Promise.all([
        useSettingsStore.getState().fetchSettings(),
        fetch("/api/tunnel/status", { cache: "no-store" })
      ]);
      if (settingsData) {
        setRequireApiKey(settingsData.requireApiKey || false);
        setRequireLogin(settingsData.requireLogin !== false);
        setHasPassword(settingsData.hasPassword || false);
        setTunnelDashboardAccess(settingsData.tunnelDashboardAccess || false);
      }
      if (statusRes.ok) {
        const data = await statusRes.json();
        const tEnabled = data.tunnel?.settingsEnabled ?? data.tunnel?.enabled ?? false;
        const tUrl = data.tunnel?.tunnelUrl || "";
        setTunnelUrl(tUrl);
        setTunnelPublicUrl(data.tunnel?.publicUrl || "");
        setTunnelEnabled(tEnabled);
        updateReachable(null, tunnelClientReachableRef, tunnelMissRef, setTunnelReachable, tunnelEverReachableRef, setTunnelEverReachable);

        const tsEn = data.tailscale?.settingsEnabled ?? data.tailscale?.enabled ?? false;
        const tsUrlVal = data.tailscale?.tunnelUrl || "";
        setTsUrl(tsUrlVal);
        setTsEnabled(tsEn);
        updateReachable(null, tsClientReachableRef, tsMissRef, setTsReachable, tsEverReachableRef, setTsEverReachable);
      }
    } catch (error) {
      console.log("Error loading settings:", error);
    } finally {
      setTunnelChecking(false);
    }
  };

  const handleTunnelDashboardAccess = async (value) => {
    try {
      const updated = await useSettingsStore.getState().patchSettings({ tunnelDashboardAccess: value });
      if (updated) setTunnelDashboardAccess(value);
    } catch (error) {
      console.log("Error updating tunnelDashboardAccess:", error);
    }
  };

  const handleRequireApiKey = async (value) => {
    try {
      const updated = await useSettingsStore.getState().patchSettings({ requireApiKey: value });
      if (updated) setRequireApiKey(value);
    } catch (error) {
      console.log("Error updating requireApiKey:", error);
    }
  };

  const fetchData = async () => {
    try {
      const fetchKeys = async () => {
        const res = await fetch("/api/keys");
        if (!res.ok) return [];
        const data = await res.json();
        return data.keys || [];
      };

      let existing = await fetchKeys();
      if (existing.length === 0) {
        try {
          const createRes = await fetch("/api/keys", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: "Default Key" }),
          });
          if (createRes.ok) existing = await fetchKeys();
        } catch {  }
      }
      setKeys(existing);
    } catch (error) {
      console.log("Error fetching data:", error);
    } finally {
      setLoading(false);
    }
  };

  const pingTunnelHealth = async (...urls) => {
    setTunnelLoading(true);
    setTunnelProgress("Waiting for tunnel ready...");
    const targets = urls.filter(Boolean).map((u) => `${u}/api/health`);
    const start = Date.now();
    while (Date.now() - start < TUNNEL_PING_MAX_MS) {
      await new Promise((r) => setTimeout(r, TUNNEL_PING_INTERVAL_MS));
      const ok = await Promise.any(targets.map(async (h) => {
        const p = await fetch(h, { mode: "cors", cache: "no-store" });
        if (p.ok) return true;
        throw new Error("not ready");
      })).catch(() => false);
      if (ok) {
        setTunnelEnabled(true);
        setTunnelLoading(false);
        setTunnelProgress("");
        return true;
      }
      if ((Date.now() - start) % 10000 < TUNNEL_PING_INTERVAL_MS) {
        try {
          const statusRes = await fetch("/api/tunnel/status");
          if (statusRes.ok) {
            const status = await statusRes.json();
            if (!status.tunnel?.enabled) {
              setTunnelStatus({ type: "error", message: "Tunnel process stopped unexpectedly." });
              setTunnelLoading(false);
              setTunnelProgress("");
              return false;
            }
          }
        } catch {  }
      }
    }
    setTunnelStatus({ type: "error", message: "Tunnel created but not reachable. Please try again." });
    setTunnelLoading(false);
    setTunnelProgress("");
    return false;
  };

  const handleEnableTunnel = async () => {
    setShowEnableTunnelModal(false);
    setTunnelLoading(true);
    setTunnelStatus(null);
    setTunnelProgress("Creating tunnel...");

    let polling = true;
    const pollProgress = async () => {
      while (polling) {
        try {
          const r = await fetch("/api/tunnel/status");
          if (r.ok) {
            const s = await r.json();
            if (s.download?.downloading) {
              setTunnelProgress(`Downloading cloudflared... ${s.download.progress}%`);
            } else if (polling) {
              setTunnelProgress("Creating tunnel...");
            }
          }
        } catch {  }
        await new Promise((r) => setTimeout(r, 1000));
      }
    };
    pollProgress();

    try {
      const res = await fetch("/api/tunnel/enable", { method: "POST" });
      polling = false;
      const data = await res.json();
      if (!res.ok) {
        setTunnelStatus({ type: "error", message: data.error || "Failed to enable tunnel" });
        return;
      }

      const url = data.tunnelUrl;
      if (!url) {
        setTunnelStatus({ type: "error", message: "No tunnel URL returned" });
        return;
      }

      setTunnelUrl(url);
      setTunnelPublicUrl(data.publicUrl || "");
      await pingTunnelHealth(data.publicUrl, url);
    } catch (error) {
      setTunnelStatus({ type: "error", message: error.message });
    } finally {
      polling = false;
      setTunnelLoading(false);
      setTunnelProgress("");
    }
  };

  const handleDisableTunnel = async () => {
    setTunnelLoading(true);
    setTunnelStatus(null);
    try {
      const res = await fetch("/api/tunnel/disable", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setTunnelEnabled(false);
        setTunnelUrl("");
        setShowDisableTunnelModal(false);
        setTunnelStatus({ type: "success", message: "Tunnel disabled" });
      } else {
        setTunnelStatus({ type: "error", message: data.error || "Failed to disable tunnel" });
      }
    } catch (error) {
      setTunnelStatus({ type: "error", message: error.message });
    } finally {
      setTunnelLoading(false);
    }
  };

  const checkTailscaleInstalled = async () => {
    setTsInstalled(null);
    try {
      const res = await fetch("/api/tunnel/tailscale-check");
      if (res.ok) {
        const data = await res.json();
        setTsInstalled(data.installed);
        return data;
      }
    } catch {  }
    setTsInstalled(false);
    return { installed: false };
  };

  const handleInstallTailscale = async () => {
    setTsInstalling(true);
    setTsStatus(null);
    setTsInstallLog([]);
    try {
      const res = await fetch("/api/tunnel/tailscale-install", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sudoPassword: tsSudoPassword }),
      });
      setTsSudoPassword("");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const part of parts) {
          const lines = part.split("\n");
          let event = "progress";
          let data = null;
          for (const line of lines) {
            if (line.startsWith("event: ")) event = line.slice(7).trim();
            if (line.startsWith("data: ")) {
              try { data = JSON.parse(line.slice(6)); } catch {  }
            }
          }
          if (!data) continue;
          if (event === "progress") {
            setTsInstallLog((prev) => [...prev.slice(-50), data.message]);
          } else if (event === "done") {
            setTsInstalled(true);
            setTsInstalling(false);
            setShowTsModal(false);
            handleConnectTailscale();
            return;
          } else if (event === "error") {
            setTsStatus({ type: "error", message: data.error || "Install failed" });
          }
        }
      }
    } catch (e) {
      setTsStatus({ type: "error", message: e.message });
    } finally {
      setTsInstalling(false);
    }
  };

  const pingTsHealth = async (url) => {
    setTsProgress("Waiting for Tailscale ready...");
    const healthUrl = `${url}/api/health`;
    const start = Date.now();
    while (Date.now() - start < TUNNEL_PING_MAX_MS) {
      await new Promise((r) => setTimeout(r, TUNNEL_PING_INTERVAL_MS));
      try {
        const ping = await fetch(healthUrl, { mode: "no-cors", cache: "no-store" });
        if (ping.ok || ping.type === "opaque") return true;
      } catch {  }
    }
    return false;
  };

  const requestUserAuth = (url, label) => {
    setTsAuthUrl(url);
    setTsAuthLabel(label);
  };

  const clearUserAuth = () => {
    setTsAuthUrl("");
    setTsAuthLabel("");
  };

  const handleConnectTailscale = async () => {
    setShowTsModal(false);
    setTsConnecting(true);
    setTsLoading(true);
    setTsStatus(null);
    setTsProgress("Connecting...");
    clearUserAuth();
    try {
      const res = await fetch("/api/tunnel/tailscale-enable", { method: "POST" });
      const data = await res.json();

      if (res.ok && data.success) {
        setTsUrl(data.tunnelUrl || "");
        const reachable = await pingTsHealth(data.tunnelUrl);
        setTsEnabled(true);
        setTsStatus(reachable ? null : { type: "warning", message: "Connected but not reachable yet." });
        return;
      }

      if (data.needsLogin && data.authUrl) {
        requestUserAuth(data.authUrl, "Open Login Page");
        setTsProgress("Login required — click \"Open Login Page\" to continue");
        for (let i = 0; i < 40; i++) {
          await new Promise((r) => setTimeout(r, 3000));
          try {
            const r2 = await fetch("/api/tunnel/tailscale-check");
            if (r2.ok) {
              const check = await r2.json();
              if (check.loggedIn) {
                clearUserAuth();
                setTsProgress("Starting funnel...");
                const res2 = await fetch("/api/tunnel/tailscale-enable", { method: "POST" });
                const data2 = await res2.json();
                if (res2.ok && data2.success) {
                  setTsUrl(data2.tunnelUrl || "");
                  const ok2 = await pingTsHealth(data2.tunnelUrl);
                  setTsEnabled(true);
                  setTsStatus(ok2 ? null : { type: "warning", message: "Connected but not reachable yet." });
                } else if (data2.funnelNotEnabled && data2.enableUrl) {
                  await pollFunnelEnable(data2.enableUrl);
                } else {
                  setTsStatus({ type: "error", message: data2.error || "Failed to start funnel" });
                }
                return;
              }
            }
          } catch {  }
        }
        clearUserAuth();
        setTsStatus({ type: "error", message: "Login timed out. Please try again." });
        return;
      }

      if (data.funnelNotEnabled && data.enableUrl) {
        await pollFunnelEnable(data.enableUrl);
        return;
      }

      setTsStatus({ type: "error", message: data.error || "Failed to connect" });
    } catch (error) {
      setTsStatus({ type: "error", message: error.message });
    } finally {
      setTsLoading(false);
      setTsConnecting(false);
      setTsProgress("");
      clearUserAuth();
    }
  };

  const pollFunnelEnable = async (enableUrl) => {
    requestUserAuth(enableUrl, "Open Funnel Settings");
    setTsProgress("Click \"Open Funnel Settings\" to enable Funnel...");
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      try {
        const res = await fetch("/api/tunnel/tailscale-enable", { method: "POST" });
        const data = await res.json();
        if (res.ok && data.success) {
          clearUserAuth();
          setTsUrl(data.tunnelUrl || "");
          const ok3 = await pingTsHealth(data.tunnelUrl);
          setTsEnabled(true);
          setTsStatus(ok3 ? null : { type: "warning", message: "Connected but not reachable yet." });
          return;
        }
        if (data.funnelNotEnabled) continue;
        if (data.error) {
          clearUserAuth();
          setTsStatus({ type: "error", message: data.error });
          return;
        }
      } catch {  }
    }
    clearUserAuth();
    setTsStatus({ type: "error", message: "Timed out waiting for Funnel to be enabled." });
  };

  const handleDisableTailscale = async () => {
    setTsLoading(true);
    setTsStatus(null);
    try {
      const res = await fetch("/api/tunnel/tailscale-disable", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setTsEnabled(false);
        setTsUrl("");
        setShowDisableTsModal(false);
        setTsStatus({ type: "success", message: "Tailscale disabled" });
      } else {
        setTsStatus({ type: "error", message: data.error || "Failed to disable Tailscale" });
      }
    } catch (e) {
      setTsStatus({ type: "error", message: e.message });
    } finally {
      setTsLoading(false);
    }
  };

  const handleOpenTsModal = async () => {
    setTsStatus(null);
    setTsInstallLog([]);
    const data = await checkTailscaleInstalled();
    if (data?.installed && data?.hasCachedPassword) {
      handleConnectTailscale();
    } else {
      setShowTsModal(true);
    }
  };

  const handleCreateKey = async () => {
    if (!newKeyName.trim()) return;

    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newKeyName.trim(),
          access: {
            prefixMode: newKeyAccess.prefixMode,
            prefixes: newKeyAccess.prefixMode === "custom" ? newKeyAccess.prefixes : [],
            modelMode: newKeyAccess.modelMode,
            models: newKeyAccess.modelMode === "custom" ? newKeyAccess.models : [],
          },
          limits: { ...newKeyLimits, note: newKeyNote.trim() },
        }),
      });
      const data = await res.json();

      if (res.ok) {
        setCreatedKey(data.key);
        await fetchData();
        setNewKeyName("");
        setNewKeyNote("");
        setNewKeyAccess(DEFAULT_KEY_ACCESS);
        setNewKeyLimits(DEFAULT_KEY_LIMITS);
        setShowNewKeyLimits(false);
        setShowAddModal(false);
      }
    } catch (error) {
      console.log("Error creating key:", error);
    }
  };

  const handleDeleteKey = async (id) => {
    setConfirmState({
      title: "Delete API Key",
      message: "Delete this API key?",
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const res = await fetch(`/api/keys/${id}`, { method: "DELETE" });
          if (res.ok) {
            setKeys(keys.filter((k) => k.id !== id));
            setVisibleKeys(prev => {
              const next = new Set(prev);
              next.delete(id);
              return next;
            });
          }
        } catch (error) {
          console.log("Error deleting key:", error);
        }
      }
    });
  };

  const handleToggleKey = async (id, isActive) => {
    try {
      const res = await fetch(`/api/keys/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      if (res.ok) {
        setKeys(prev => prev.map(k => k.id === id ? { ...k, isActive } : k));
      }
    } catch (error) {
      console.log("Error toggling key:", error);
    }
  };

  const handleUpdateKeyAccess = async (id, access) => {
    try {
      const res = await fetch(`/api/keys/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ access }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.key) {
        setKeys(prev => prev.map(k => k.id === id ? { ...k, access: data.key.access } : k));
      } else {
        console.log("Error updating key access:", data.error || res.status);
      }
    } catch (error) {
      console.log("Error updating key access:", error);
    }
  };

  const handleUpdateKeyLimits = async (id, limits) => {
    try {
      const res = await fetch(`/api/keys/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limits }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.key) {
        setKeys(prev => prev.map(k => k.id === id ? { ...k, limits: data.key.limits, usage: data.key.usage || k.usage } : k));
      }
    } catch (error) {
      console.log("Error updating key limits:", error);
    }
  };

  const handleResetKeyUsage = async (id) => {
    try {
      const res = await fetch(`/api/keys/${id}/reset-usage`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.usage) {
        setKeys(prev => prev.map(k => k.id === id ? { ...k, usage: data.usage } : k));
      }
    } catch (error) {
      console.log("Error resetting key usage:", error);
    }
  };

  const handleOpenEditKey = (key) => {
    setEditingKey(key);
    setEditKeyName(key.name || "");
    setEditKeyNote(key.limits?.note || "");
  };

  const handleSaveKeyMeta = async () => {
    if (!editingKey || !editKeyName.trim()) return;
    setSavingKeyMeta(true);
    try {
      const res = await fetch(`/api/keys/${editingKey.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editKeyName.trim(),
          note: editKeyNote.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.key) {
        setKeys((prev) => prev.map((k) => (k.id === editingKey.id ? { ...k, name: data.key.name, limits: data.key.limits } : k)));
        setEditingKey(null);
      }
    } catch (error) {
      console.log("Error updating key details:", error);
    } finally {
      setSavingKeyMeta(false);
    }
  };

  const maskKey = (fullKey) => {
    if (!fullKey || fullKey.length <= 10) return fullKey || "";
    return fullKey.slice(0, 6) + "•".repeat(fullKey.length - 10) + fullKey.slice(-4);
  };

  const toggleKeyVisibility = (keyId) => {
    setVisibleKeys(prev => {
      const next = new Set(prev);
      if (next.has(keyId)) next.delete(keyId);
      else next.add(keyId);
      return next;
    });
  };

  const [baseUrl, setBaseUrl] = useState("/v1");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setBaseUrl(`${window.location.origin}/v1`);
    }
  }, []);

  if (loading) {
    return <EndpointPageSkeleton />;
  }

  const currentEndpoint = baseUrl;
  const activeSnippetEndpoint =
    tunnelEnabled && tunnelReachable && (tunnelPublicUrl || tunnelUrl)
      ? `${tunnelPublicUrl || tunnelUrl}/v1`
      : currentEndpoint;

  const buildSnippet = (keyStr, lang) => {
    const token = keyStr || "YOUR_API_KEY";
    if (lang === "python") {
      return `from openai import OpenAI\n\nclient = OpenAI(\n    base_url="${activeSnippetEndpoint}",\n    api_key="${token}",\n)\n\nres = client.chat.completions.create(\n    model="auto",\n    messages=[{"role": "user", "content": "Hello!"}],\n)\nprint(res.choices[0].message.content)`;
    }
    if (lang === "js") {
      return `import OpenAI from "openai";\n\nconst client = new OpenAI({\n  baseURL: "${activeSnippetEndpoint}",\n  apiKey: "${token}",\n});\n\nconst res = await client.chat.completions.create({\n  model: "auto",\n  messages: [{ role: "user", content: "Hello!" }],\n});\nconsole.log(res.choices[0].message.content);`;
    }
    return `curl ${activeSnippetEndpoint}/chat/completions \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer ${token}" \\\n  -d '{\n    "model": "auto",\n    "messages": [{"role": "user", "content": "Hello!"}]\n  }'`;
  };

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <Card>
        <div className="mb-4 pb-3 border-b border-border/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-9 rounded-2xl bg-primary/12 text-primary ring-1 ring-primary/20 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[19px]">api</span>
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-text-main tracking-tight">API Endpoint</h2>
              <p className="text-xs text-text-muted">Connect any OpenAI, Anthropic, or Gemini client using these gateways</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/12 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[11px] font-medium">
              <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Local Ready
            </span>
            {(tunnelEnabled || tsEnabled) && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/12 border border-primary/20 text-primary text-[11px] font-medium">
                <span className="size-1.5 rounded-full bg-primary" />
                {[tunnelEnabled && "Tunnel", tsEnabled && "Tailscale"].filter(Boolean).join(" + ")}
              </span>
            )}
            <button
              type="button"
              onClick={() => setSnippetKey(keys[0] || { name: "Gateway", key: "YOUR_API_KEY" })}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl glass-pill hover:border-primary/35 text-xs font-medium text-text-main transition-all cursor-pointer"
            >
              <Code2 className="size-3.5 text-primary" />
              <span>Quick Snippet</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-between gap-3 rounded-2xl glass-subcard p-4 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="size-2 rounded-full bg-emerald-500 shrink-0" />
                <span className="text-xs font-semibold text-text-main uppercase tracking-wide">Local</span>
                <span className="px-2 py-0.5 rounded-full glass-pill text-[10px] font-medium text-text-muted">
                  Primary
                </span>
              </div>
              <span className="text-[11px] font-mono text-text-muted shrink-0">/v1</span>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl glass-input px-3 h-10 min-w-0">
              <code className="text-xs font-mono text-text-main truncate select-all min-w-0 flex-1">
                {currentEndpoint}
              </code>
              <button
                type="button"
                onClick={() => copy(currentEndpoint, "local_url")}
                className="inline-flex items-center justify-center size-7 rounded-lg text-text-muted hover:text-text-main hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                title="Copy local URL"
                aria-label="Copy local URL"
              >
                {copied === "local_url" ? (
                  <Check className="size-3.5 text-emerald-500" />
                ) : (
                  <Copy className="size-3.5" />
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] text-text-muted pt-0.5">
              <span className="truncate">Direct gateway • Zero latency</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-medium shrink-0">Online</span>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
            <div className="flex flex-col justify-between gap-3 rounded-2xl glass-subcard p-4 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`size-2 rounded-full shrink-0 ${
                      tunnelEnabled && tunnelReachable
                        ? "bg-primary"
                        : tunnelEnabled || tunnelLoading
                        ? "bg-amber-500 animate-pulse"
                        : "bg-text-subtle/50"
                    }`}
                  />
                  <span className="text-xs font-semibold text-text-main uppercase tracking-wide truncate">
                    Tunnel
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {tunnelEnabled && !tunnelLoading && tunnelReachable ? (
                    <button
                      type="button"
                      onClick={() => setShowDisableTunnelModal(true)}
                      className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg bg-red-500/10 text-red-500 hover:bg-red-500/20 text-[11px] font-medium transition-colors cursor-pointer"
                      title="Disable Tunnel"
                    >
                      <span className="material-symbols-outlined text-[14px]">power_settings_new</span>
                      <span>Disable</span>
                    </button>
                  ) : (tunnelEnabled || tunnelLoading || tunnelChecking) ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (tunnelLoading) { setTunnelLoading(false); setTunnelProgress(""); }
                        else if (tunnelChecking) setTunnelChecking(false);
                        else setShowDisableTunnelModal(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg bg-red-500/10 text-red-500 hover:bg-red-500/20 text-[11px] font-medium transition-colors cursor-pointer"
                      title="Stop / Disable"
                    >
                      <span className="material-symbols-outlined text-[14px]">power_settings_new</span>
                      <span>Stop</span>
                    </button>
                  ) : (
                    <Button
                      size="xs"
                      icon="cloud_upload"
                      onClick={() => {
                        if (isLoginUnsafe) {
                          setTunnelStatus({ type: "error", message: `Security required: ${unsafeReason}` });
                          return;
                        }
                        if (!requireApiKey) {
                          setTunnelStatus({ type: "error", message: "Security required: Enable \"Require API key\" before activating the tunnel." });
                          return;
                        }
                        setShowEnableTunnelModal(true);
                      }}
                    >
                      Enable
                    </Button>
                  )}
                </div>
              </div>

              {tunnelEnabled && !tunnelLoading && tunnelReachable ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-surface px-3 h-10 min-w-0">
                  <code className="text-xs font-mono text-text-main truncate select-all min-w-0 flex-1">
                    {`${tunnelPublicUrl || tunnelUrl}/v1`}
                  </code>
                  <button
                    type="button"
                    onClick={() => copy(`${tunnelPublicUrl || tunnelUrl}/v1`, "tunnel_url")}
                    className="inline-flex items-center justify-center size-7 rounded-lg text-text-muted hover:text-text-main hover:bg-surface-2/80 transition-colors cursor-pointer shrink-0"
                    title="Copy tunnel URL"
                    aria-label="Copy tunnel URL"
                  >
                    {copied === "tunnel_url" ? (
                      <Check className="size-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
                  </button>
                </div>
              ) : tunnelEnabled && !tunnelLoading && !tunnelReachable ? (
                <div className="h-10 flex items-center gap-2 px-3 rounded-xl border border-amber-300/70 dark:border-amber-800/70 bg-amber-500/5 text-xs text-amber-600 dark:text-amber-400 min-w-0">
                  <span className="material-symbols-outlined animate-spin text-sm shrink-0">progress_activity</span>
                  <span className="min-w-0 truncate">{tunnelEverReachable ? "Reconnecting..." : "Checking..."}</span>
                </div>
              ) : tunnelLoading ? (
                <div className="h-10 flex items-center gap-2 px-3 rounded-xl border border-border/60 bg-surface text-xs text-text-muted min-w-0">
                  <span className="material-symbols-outlined animate-spin text-sm shrink-0">progress_activity</span>
                  <span className="min-w-0 truncate">{tunnelProgress || "Creating tunnel..."}</span>
                </div>
              ) : tunnelStatus?.type === "error" ? (
                <div className="min-h-10 flex items-center gap-2 px-3 py-1.5 rounded-xl border border-red-300/70 dark:border-red-800/70 bg-red-500/5 text-xs text-red-600 dark:text-red-400 min-w-0">
                  <span className="material-symbols-outlined text-sm shrink-0">error</span>
                  <span className="min-w-0 break-words">{tunnelStatus.message}</span>
                </div>
              ) : tunnelChecking ? (
                <div className="h-10 flex items-center gap-2 px-3 rounded-xl border border-border/60 bg-surface text-xs text-text-muted min-w-0">
                  <span className="material-symbols-outlined animate-spin text-sm shrink-0">progress_activity</span>
                  <span className="min-w-0 truncate">Checking...</span>
                </div>
              ) : (
                <div className="h-10 flex items-center px-3 rounded-xl border border-border/50 bg-surface/60 text-xs text-text-muted font-mono truncate min-w-0">
                  Public Cloudflare proxy
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-[11px] text-text-muted pt-0.5">
                <span className="truncate">Cloudflare HTTPS</span>
                <span className={`font-medium shrink-0 ${tunnelEnabled && tunnelReachable ? "text-primary" : ""}`}>
                  {tunnelEnabled && tunnelReachable ? "Active" : tunnelLoading || tunnelChecking ? "Pending" : "Standby"}
                </span>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-2xl glass-subcard p-4 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`size-2 rounded-full shrink-0 ${
                      tsEnabled && tsReachable
                        ? "bg-primary"
                        : tsEnabled || tsLoading || tsConnecting
                        ? "bg-amber-500 animate-pulse"
                        : "bg-text-subtle/50"
                    }`}
                  />
                  <span className="text-xs font-semibold text-text-main uppercase tracking-wide truncate">
                    Tailscale
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {tsEnabled && !tsLoading && tsReachable ? (
                    <button
                      type="button"
                      onClick={() => setShowDisableTsModal(true)}
                      className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg bg-red-500/10 text-red-500 hover:bg-red-500/20 text-[11px] font-medium transition-colors cursor-pointer"
                      title="Disable Tailscale"
                    >
                      <span className="material-symbols-outlined text-[14px]">power_settings_new</span>
                      <span>Disable</span>
                    </button>
                  ) : (tsLoading || tsConnecting) ? (
                    <>
                      {tsAuthUrl && (
                        <Button
                          size="xs"
                          icon="open_in_new"
                          onClick={() => window.open(tsAuthUrl, "tailscale_auth", "width=600,height=700,noopener,noreferrer")}
                        >
                          {tsAuthLabel || "Open"}
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={() => { setTsLoading(false); setTsConnecting(false); setTsProgress(""); clearUserAuth(); }}
                        className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg bg-red-500/10 text-red-500 hover:bg-red-500/20 text-[11px] font-medium transition-colors cursor-pointer"
                        title="Stop"
                      >
                        <span className="material-symbols-outlined text-[14px]">power_settings_new</span>
                        <span>Stop</span>
                      </button>
                    </>
                  ) : tsStatus?.type === "error" ? (
                    <Button size="xs" icon="vpn_lock" onClick={handleOpenTsModal}>Enable</Button>
                  ) : (
                    <Button
                      size="xs"
                      icon="vpn_lock"
                      onClick={() => {
                        if (isLoginUnsafe) {
                          setTsStatus({ type: "error", message: `Security required: ${unsafeReason}` });
                          return;
                        }
                        handleOpenTsModal();
                      }}
                      className="bg-linear-to-r from-indigo-500 to-purple-500 hover:from-indigo-600 hover:to-purple-600 text-white!"
                    >
                      Enable
                    </Button>
                  )}
                </div>
              </div>

              {tsEnabled && !tsLoading && tsReachable ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-surface px-3 h-10 min-w-0">
                  <code className="text-xs font-mono text-text-main truncate select-all min-w-0 flex-1">
                    {`${tsUrl}/v1`}
                  </code>
                  <button
                    type="button"
                    onClick={() => copy(`${tsUrl}/v1`, "ts_url")}
                    className="inline-flex items-center justify-center size-7 rounded-lg text-text-muted hover:text-text-main hover:bg-surface-2/80 transition-colors cursor-pointer shrink-0"
                    title="Copy Tailscale URL"
                    aria-label="Copy Tailscale URL"
                  >
                    {copied === "ts_url" ? (
                      <Check className="size-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
                  </button>
                </div>
              ) : tsEnabled && !tsLoading && !tsReachable ? (
                <div className="h-10 flex items-center gap-2 px-3 rounded-xl border border-amber-300/70 dark:border-amber-800/70 bg-amber-500/5 text-xs text-amber-600 dark:text-amber-400 min-w-0">
                  <span className="material-symbols-outlined animate-spin text-sm shrink-0">progress_activity</span>
                  <span className="min-w-0 truncate">{tsEverReachable ? "Reconnecting..." : "Checking..."}</span>
                </div>
              ) : (tsLoading || tsConnecting) ? (
                <div className="h-10 flex items-center gap-2 px-3 rounded-xl border border-border/60 bg-surface text-xs text-text-muted min-w-0">
                  <span className="material-symbols-outlined animate-spin text-sm shrink-0">progress_activity</span>
                  <span className="min-w-0 truncate">{tsProgress || "Connecting..."}</span>
                </div>
              ) : tsStatus?.type === "error" ? (
                <div className="min-h-10 flex items-center gap-2 px-3 py-1.5 rounded-xl border border-red-300/70 dark:border-red-800/70 bg-red-500/5 text-xs text-red-600 dark:text-red-400 min-w-0">
                  <span className="material-symbols-outlined text-sm shrink-0">error</span>
                  <span className="min-w-0 break-words">{tsStatus.message}</span>
                </div>
              ) : (
                <div className="h-10 flex items-center px-3 rounded-xl border border-border/50 bg-surface/60 text-xs text-text-muted font-mono truncate min-w-0">
                  Private mesh VPN
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-[11px] text-text-muted pt-0.5">
                <span className="truncate">Tailscale Funnel</span>
                <span className={`font-medium shrink-0 ${tsEnabled && tsReachable ? "text-primary" : ""}`}>
                  {tsEnabled && tsReachable ? "Active" : tsLoading || tsConnecting ? "Pending" : "Standby"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {isLoginUnsafe && !tunnelEnabled && !tsEnabled && (
          <div className="mt-4">
            <SecurityWarning
              message={unsafeReason}
              action={{ label: "Open settings", href: "/dashboard/profile" }}
            />
          </div>
        )}

        {(tunnelEnabled || tsEnabled) && (
          <div className="mt-4 flex flex-col gap-2">
            {!requireApiKey && (
              <SecurityWarning
                message="Require API key is disabled — your endpoint is publicly accessible without authentication."
                action={{ label: "Enable", href: "#require-api-key" }}
              />
            )}
            {(!requireLogin || !hasPassword) && (
              <SecurityWarning
                message={
                  !requireLogin
                    ? "Require login is disabled — anyone can access your dashboard via tunnel."
                    : "Dashboard uses the default password — change it in Profile settings."
                }
                action={{
                  label: !requireLogin ? "Enable" : "Change password",
                  href: "/dashboard/profile",
                }}
              />
            )}
          </div>
        )}

        {(tunnelEnabled || tsEnabled) && (
          <div className="mt-4 pt-4 border-t border-border flex flex-wrap items-center gap-3">
            <Toggle
              checked={tunnelDashboardAccess}
              onChange={() => handleTunnelDashboardAccess(!tunnelDashboardAccess)}
            />
            <div className="flex items-center gap-1.5 min-w-0">
              <p className="font-medium text-sm">Allow dashboard access via tunnel</p>
              <Tooltip text="When enabled, the dashboard can be accessed through your tunnel or Tailscale URL (login still required). When disabled, dashboard access via tunnel/Tailscale is completely blocked." />
            </div>
          </div>
        )}
      </Card>

      <Card id="require-api-key">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-border/60">
          <div className="flex items-center gap-2.5">
            <div className="size-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]">vpn_key</span>
            </div>
            <div>
              <h2 className="text-sm font-semibold text-text-main uppercase tracking-wide flex items-center gap-2">
                API Keys
                <span className="px-2 py-0.5 rounded-full bg-surface-2 text-[11px] font-medium text-text-muted normal-case tracking-normal">
                  {keys.length}
                </span>
              </h2>
              <p className="text-xs text-text-muted">Manage client access tokens and per-key model permissions</p>
            </div>
          </div>
          <Button
            size="sm"
            icon="add"
            onClick={() => {
              setNewKeyAccess(DEFAULT_KEY_ACCESS);
              loadAccessOptions();
              setShowAddModal(true);
            }}
          >
            Create Key
          </Button>
        </div>

        <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl glass-subcard mb-4">
          <div className="min-w-0 flex-1">
            <p className="font-medium text-sm text-text-main">Require API key</p>
            <p className="text-xs text-text-muted mt-0.5">
              Requests without a valid key will be rejected
            </p>
          </div>
          <div className="shrink-0">
            <Toggle
              checked={requireApiKey}
              onChange={() => handleRequireApiKey(!requireApiKey)}
            />
          </div>
        </div>

        {isRemoteHost && !requireApiKey && (
          <div className="mb-4">
            <SecurityWarning message="Endpoint is exposed without an API key." />
          </div>
        )}

        {keys.length === 0 ? (
          <div className="text-center py-12 rounded-2xl border border-dashed border-border/70 glass-subcard">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary/12 text-primary mb-3 ring-1 ring-primary/20">
              <KeyRound className="size-6" />
            </div>
            <p className="text-text-main font-medium mb-1">No API keys yet</p>
            <p className="text-xs text-text-muted mb-4">Create your first API key to get started</p>
            <Button
              size="sm"
              icon="add"
              onClick={() => {
                setNewKeyAccess(DEFAULT_KEY_ACCESS);
                loadAccessOptions();
                setShowAddModal(true);
              }}
            >
              Create Key
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
            {keys.map((key) => (
              <div
                key={key.id}
                className={`group flex flex-col justify-between rounded-2xl glass-subcard p-4 sm:p-5 transition-all hover:border-primary/30 ${key.isActive === false ? "opacity-65" : ""}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2.5 mb-2.5">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div className="size-9 rounded-xl bg-primary/12 text-primary ring-1 ring-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                        <KeyRound className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <p className="text-sm font-semibold text-text-main truncate max-w-full">{key.name}</p>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 border ${
                            key.isActive === false
                              ? "bg-amber-500/12 text-amber-500 border-amber-500/20"
                              : "bg-emerald-500/12 text-emerald-500 border-emerald-500/20"
                          }`}>
                            {key.isActive === false ? "Paused" : "Active"}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                          <span className="text-[11px] text-text-muted">
                            Created {new Date(key.createdAt).toLocaleDateString()}
                          </span>
                          {key.limits?.note && (
                            <span className="text-[11px] text-text-muted truncate max-w-[220px]" title={key.limits.note}>
                              · {key.limits.note}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenEditKey(key)}
                        className="inline-flex items-center justify-center size-7 rounded-lg glass-pill text-text-muted hover:text-text-main hover:border-primary/35 transition-all cursor-pointer"
                        title="Edit name & note"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSnippetKey(key)}
                        className="inline-flex items-center justify-center size-7 rounded-lg glass-pill text-text-muted hover:text-primary hover:border-primary/35 transition-all cursor-pointer"
                        title="Code snippet"
                      >
                        <Code2 className="size-3.5" />
                      </button>
                      <Toggle
                        size="sm"
                        checked={key.isActive ?? true}
                        onChange={(checked) => {
                          if (key.isActive && !checked) {
                            setConfirmState({
                              title: "Pause API Key",
                              message: `Pause API key "${key.name}"?\n\nThis key will stop working immediately but can be resumed later.`,
                              onConfirm: async () => {
                                setConfirmState(null);
                                handleToggleKey(key.id, checked);
                              }
                            });
                          } else {
                            handleToggleKey(key.id, checked);
                          }
                        }}
                        title={key.isActive ? "Pause key" : "Resume key"}
                      />
                      <button
                        type="button"
                        onClick={() => handleDeleteKey(key.id)}
                        className="inline-flex items-center justify-center size-7 rounded-lg border border-rose-500/20 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 transition-colors cursor-pointer"
                        title="Delete key"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className="h-9 flex flex-1 items-center px-3 rounded-xl glass-input min-w-0">
                      <code className="text-xs text-text-main font-mono truncate select-all w-full">
                        {visibleKeys.has(key.id) ? key.key : maskKey(key.key)}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleKeyVisibility(key.id)}
                      className="inline-flex items-center justify-center gap-1 px-2.5 h-9 rounded-xl glass-pill hover:border-primary/35 text-text-muted hover:text-text-main text-xs font-medium transition-all cursor-pointer shrink-0"
                      title={visibleKeys.has(key.id) ? "Hide key" : "Show key"}
                    >
                      {visibleKeys.has(key.id) ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      <span className="hidden sm:inline">{visibleKeys.has(key.id) ? "Hide" : "Show"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => copy(key.key, key.id)}
                      className="inline-flex items-center justify-center gap-1 px-2.5 h-9 rounded-xl glass-pill hover:border-primary/35 text-text-muted hover:text-text-main text-xs font-medium transition-all cursor-pointer shrink-0"
                      title="Copy key"
                    >
                      {copied === key.id ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                      <span className="hidden sm:inline">{copied === key.id ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-border/50">
                  <KeyAccessControls
                    apiKey={key}
                    onChange={(access) => handleUpdateKeyAccess(key.id, access)}
                    onChangeLimits={(limits) => handleUpdateKeyLimits(key.id, limits)}
                    onResetUsage={() => handleResetKeyUsage(key.id)}
                    accessOptions={accessOptions}
                    optionsLoading={accessOptionsLoading}
                    onOpenOptions={loadAccessOptions}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        isOpen={showAddModal}
        title="Create API Key"
        size="xl"
        onClose={() => {
          setShowAddModal(false);
          setNewKeyName("");
          setNewKeyNote("");
          setNewKeyAccess(DEFAULT_KEY_ACCESS);
          setNewKeyLimits(DEFAULT_KEY_LIMITS);
          setShowNewKeyLimits(false);
        }}
      >
        <div className="flex flex-col gap-5">
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">Quick Presets</p>
            <div className="flex flex-wrap gap-2">
              {[
                {
                  label: "Full Access",
                  note: "Unrestricted full gateway access",
                  limits: DEFAULT_KEY_LIMITS,
                  showLimits: false,
                },
                {
                  label: "Budget Safe ($5/day)",
                  note: "Daily spend cap $5, 30 RPM",
                  limits: { ...DEFAULT_KEY_LIMITS, maxCostPerDay: 5, maxRequestsPerMinute: 30 },
                  showLimits: true,
                },
                {
                  label: "Coding CLI (60 RPM)",
                  note: "IDE / CLI tools preset",
                  limits: { ...DEFAULT_KEY_LIMITS, maxRequestsPerMinute: 60, maxConcurrent: 6 },
                  showLimits: true,
                },
                {
                  label: "Trial Key (7d · 100/day)",
                  note: "7-day trial, 100 req/day",
                  limits: {
                    ...DEFAULT_KEY_LIMITS,
                    maxRequestsPerDay: 100,
                    maxRequestsPerMinute: 15,
                    expiresAt: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
                  },
                  showLimits: true,
                },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    if (!newKeyName.trim()) setNewKeyName(preset.label);
                    setNewKeyNote(preset.note);
                    setNewKeyLimits(preset.limits);
                    setShowNewKeyLimits(preset.showLimits);
                  }}
                  className="px-3 h-8 rounded-xl glass-pill hover:border-primary/40 hover:text-primary text-xs font-medium text-text-main transition-all cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Key Name"
              required
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="Production Key"
            />
            <Input
              label="Note (Optional)"
              value={newKeyNote}
              onChange={(e) => setNewKeyNote(e.target.value)}
              placeholder="e.g. Cursor IDE / Mobile App / Team"
            />
          </div>
          <KeyAccessEditor
            value={newKeyAccess}
            onChange={setNewKeyAccess}
            accessOptions={accessOptions}
            loading={accessOptionsLoading}
          />
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={() => setShowNewKeyLimits((v) => !v)}
              className="self-start inline-flex items-center gap-2 px-3.5 h-9 rounded-xl glass-pill hover:border-primary/35 text-xs font-semibold text-primary transition-all cursor-pointer"
            >
              <span>{showNewKeyLimits ? "− Hide Usage Limits & IP Whitelist" : "+ Configure Usage Limits, Expiry & IP Whitelist"}</span>
            </button>
            {showNewKeyLimits && (
              <KeyLimitsEditor value={newKeyLimits} onChange={setNewKeyLimits} />
            )}
          </div>
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-3 border-t border-border/50">
            <Button
              onClick={() => {
                setShowAddModal(false);
                setNewKeyName("");
                setNewKeyNote("");
                setNewKeyAccess(DEFAULT_KEY_ACCESS);
                setNewKeyLimits(DEFAULT_KEY_LIMITS);
                setShowNewKeyLimits(false);
              }}
              variant="ghost"
              size="md"
              fullWidth
            >
              Cancel
            </Button>
            <Button onClick={handleCreateKey} size="md" fullWidth disabled={!newKeyName.trim()}>
              Create Key
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={!!createdKey}
        title="API Key Created"
        onClose={() => setCreatedKey(null)}
      >
        <div className="flex flex-col gap-4">
          <div className="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg p-4">
            <p className="text-sm text-yellow-800 dark:text-yellow-200 mb-1.5 font-medium">
              Save this key now!
            </p>
            <p className="text-xs sm:text-sm text-yellow-700 dark:text-yellow-300">
              Store this key securely. You can view or copy it later from the API Keys list.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 min-w-0">
            <Input
              value={createdKey || ""}
              readOnly
              className="flex-1 min-w-0"
              inputClassName="h-9 py-1.5 font-mono text-xs sm:text-sm"
            />
            <Button
              variant="secondary"
              icon={copied === "created_key" ? "check" : "content_copy"}
              onClick={() => copy(createdKey, "created_key")}
              className="shrink-0"
            >
              {copied === "created_key" ? "Copied!" : "Copy"}
            </Button>
          </div>
          <Button onClick={() => setCreatedKey(null)} fullWidth>
            Done
          </Button>
        </div>
      </Modal>

      <Modal
        isOpen={showEnableTunnelModal}
        title="Enable Tunnel"
        onClose={() => setShowEnableTunnelModal(false)}
      >
        <div className="flex flex-col gap-4">
          <div className="bg-surface-2 border border-border-subtle rounded-lg p-4">
            <div className="flex items-start gap-3">
              <span className="material-symbols-outlined text-primary">cloud_upload</span>
              <div>
                <p className="text-sm text-text-main font-medium mb-1">
                  Cloudflare Tunnel
                </p>
                <p className="text-sm text-text-muted">
                  Expose your local JakyRouter to the internet. No port forwarding, no static IP needed. Share endpoint URL with your team or use it in Cursor, Cline, and other AI tools from anywhere.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {TUNNEL_BENEFITS.map((benefit) => (
              <div key={benefit.title} className="flex flex-col items-center text-center p-3 rounded-lg bg-sidebar/50">
                <span className="material-symbols-outlined text-xl text-primary mb-1">{benefit.icon}</span>
                <p className="text-xs font-semibold">{benefit.title}</p>
                <p className="text-xs text-text-muted">{benefit.desc}</p>
              </div>
            ))}
          </div>

          <p className="text-xs text-text-muted">
            Requires outbound port 7844 (TCP/UDP). Connection may take 10-30s.
          </p>

          <div className="flex gap-2">
            <Button onClick={handleEnableTunnel} fullWidth>
              Start Tunnel
            </Button>
            <Button onClick={() => setShowEnableTunnelModal(false)} variant="ghost" fullWidth>Cancel</Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showDisableTunnelModal}
        title="Disable Tunnel"
        onClose={() => !tunnelLoading && setShowDisableTunnelModal(false)}
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-muted">The Cloudflare tunnel will be disconnected. Remote access via tunnel URL will stop working.</p>
          <div className="flex gap-2">
            <Button onClick={handleDisableTunnel} fullWidth disabled={tunnelLoading} variant="danger">
              {tunnelLoading ? "Disabling..." : "Disable"}
            </Button>
            <Button onClick={() => setShowDisableTunnelModal(false)} variant="ghost" fullWidth disabled={tunnelLoading}>Cancel</Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showTsModal}
        title="Tailscale Funnel"
        onClose={() => { if (!tsInstalling) { setShowTsModal(false); setTsSudoPassword(""); setTsStatus(null); } }}
      >
        <div className="flex flex-col gap-4">
          {tsInstalled === null && (
            <p className="text-sm text-text-muted flex items-center gap-2">
              <span className="material-symbols-outlined animate-spin text-sm">progress_activity</span>
              Checking...
            </p>
          )}

          {tsInstalled === false && !tsInstalling && (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-text-muted">Tailscale is not installed. Install it to enable Funnel.</p>
              <div className="flex gap-2">
                <Button onClick={handleInstallTailscale} fullWidth>
                  Install Tailscale
                </Button>
                <Button onClick={() => setShowTsModal(false)} variant="ghost" fullWidth>Cancel</Button>
              </div>
            </div>
          )}

          {tsInstalling && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 text-sm text-text-muted">
                <span className="material-symbols-outlined animate-spin text-sm">progress_activity</span>
                Installing Tailscale...
              </div>
              {tsInstallLog.length > 0 && (
                <div ref={tsLogRef} className="bg-black/5 dark:bg-white/5 rounded p-2 max-h-40 overflow-y-auto font-mono text-xs text-text-muted">
                  {tsInstallLog.map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tsInstalled === true && !tsInstalling && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-sm text-green-600 dark:text-green-400">
                <span className="material-symbols-outlined text-[16px]">check_circle</span>
                Tailscale installed
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={() => handleConnectTailscale()}
                  fullWidth
                >
                  Connect
                </Button>
                <Button onClick={() => setShowTsModal(false)} variant="ghost" fullWidth>Cancel</Button>
              </div>
            </div>
          )}

          {tsStatus && <StatusAlert status={tsStatus} />}
        </div>
      </Modal>

      <Modal
        isOpen={showDisableTsModal}
        title="Disable Tailscale"
        onClose={() => !tsLoading && setShowDisableTsModal(false)}
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-muted">Tailscale Funnel will be stopped. Remote access via Tailscale URL will stop working.</p>
          <div className="flex gap-2">
            <Button onClick={handleDisableTailscale} fullWidth disabled={tsLoading} variant="danger">
              {tsLoading ? "Disabling..." : "Disable"}
            </Button>
            <Button onClick={() => setShowDisableTsModal(false)} variant="ghost" fullWidth disabled={tsLoading}>Cancel</Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={!!editingKey}
        title="Edit API Key"
        size="sm"
        onClose={() => !savingKeyMeta && setEditingKey(null)}
      >
        <div className="flex flex-col gap-4">
          <Input
            label="Key Name"
            value={editKeyName}
            onChange={(e) => setEditKeyName(e.target.value)}
            placeholder="Production Key"
          />
          <Input
            label="Note (Optional)"
            value={editKeyNote}
            onChange={(e) => setEditKeyNote(e.target.value)}
            placeholder="e.g. Cursor IDE / Mobile App / Team member"
          />
          <div className="flex gap-2">
            <Button variant="ghost" fullWidth disabled={savingKeyMeta} onClick={() => setEditingKey(null)}>
              Cancel
            </Button>
            <Button fullWidth loading={savingKeyMeta} disabled={!editKeyName.trim()} onClick={handleSaveKeyMeta}>
              Save
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={!!snippetKey}
        title={`Quick Connect — ${snippetKey?.name || "Gateway"}`}
        size="lg"
        onClose={() => setSnippetKey(null)}
      >
        <div className="flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex items-center p-1 rounded-2xl glass-pill gap-1">
              {[
                { id: "curl", label: "cURL" },
                { id: "python", label: "Python" },
                { id: "js", label: "Node.js" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSnippetLang(tab.id)}
                  className={`px-3 py-1 rounded-xl text-xs font-medium transition-all ${
                    snippetLang === tab.id
                      ? "bg-white/90 dark:bg-white/15 text-text-main font-semibold shadow-2xs"
                      : "text-text-muted hover:text-text-main"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <Button
              size="xs"
              variant="secondary"
              icon={copied === "quick_snippet" ? "check" : "content_copy"}
              onClick={() => copy(buildSnippet(snippetKey?.key, snippetLang), "quick_snippet")}
            >
              {copied === "quick_snippet" ? "Copied" : "Copy Snippet"}
            </Button>
          </div>
          <pre className="rounded-2xl glass-subcard p-4 text-xs font-mono text-text-main overflow-x-auto leading-relaxed">
            <code>{buildSnippet(snippetKey?.key, snippetLang)}</code>
          </pre>
        </div>
      </Modal>

      <ConfirmModal
        isOpen={!!confirmState}
        onClose={() => setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title || "Confirm"}
        message={confirmState?.message}
        variant="danger"
      />
    </div>
  );
}

APIPageClient.propTypes = {
  machineId: PropTypes.string.isRequired,
};
