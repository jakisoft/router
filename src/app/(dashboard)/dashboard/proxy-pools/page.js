"use client";

import { memo, useCallback, useEffect, useMemo, useState, useRef } from "react";
import { Badge, Button, Card, ProxyPoolsSkeleton, Input, Modal, Select, Toggle, Checkbox, ConfirmModal, Pagination } from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";
import { useTranslate } from "@/i18n/useTranslate";
import { filterProxyPools, getVisibleProxyPoolSelection, updateProxyPoolSelection } from "@/shared/utils/proxyPoolSelection";
import { parseProxyBatchInput } from "@/shared/utils/proxyImport";
import { ChevronUp, ChevronDown, Cloud, UploadCloud, Terminal, Cpu, CheckSquare, FlaskConical, Pencil, Trash2, Upload, FileText, X, Search, LayoutGrid, List } from "lucide-react";

function getStatusVariant(status) {
  if (status === "active") return "success";
  if (status === "error") return "error";
  return "default";
}

function formatDateTime(value) {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Never";
  return date.toLocaleString();
}

function normalizeFormData(data = {}) {
  return {
    name: data.name || "",
    proxyUrl: data.proxyUrl || "",
    noProxy: data.noProxy || "",
    isActive: data.isActive !== false,
    strictProxy: data.strictProxy === true,
  };
}

const ProxyPoolItem = memo(function ProxyPoolItem({
  pool,
  compact,
  selected,
  disabled,
  isTesting,
  onToggleSelect,
  onToggleActive,
  onTest,
  onEdit,
  onDelete,
  t,
}) {
  if (compact) {
    return (
      <div className="list-virtual-item glass-subcard flex items-center gap-3 rounded-xl px-3.5 py-2.5 transition-colors hover:border-border">
        <Checkbox
          checked={selected}
          onChange={(event) => onToggleSelect(pool.id, event.target.checked, event.nativeEvent.shiftKey === true)}
          disabled={disabled}
          aria-label={`Select ${pool.name}`}
        />
        <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
          <div className="flex items-center gap-2 min-w-0 sm:w-52 shrink-0">
            <p className="truncate text-xs font-semibold text-text-main" title={pool.name}>{pool.name}</p>
            <Badge variant={getStatusVariant(pool.testStatus)} size="sm" dot>
              {pool.testStatus || "unknown"}
            </Badge>
          </div>
          <p className="min-w-0 flex-1 truncate text-xs font-mono text-text-muted" title={pool.proxyUrl}>
            {pool.proxyUrl}
          </p>
          <div className="flex items-center gap-1.5 shrink-0">
            {pool.type && ["vercel", "cloudflare", "deno", "netlify"].includes(pool.type) && (
              <Badge variant="default" size="sm">{pool.type}</Badge>
            )}
            <Badge variant="default" size="sm">{pool.boundConnectionCount || 0} {t("bound")}</Badge>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Toggle
            size="sm"
            checked={pool.isActive === true}
            onChange={() => onToggleActive(pool)}
            title={pool.isActive ? t("Disable") : t("Enable")}
          />
          <button
            type="button"
            onClick={() => onTest(pool.id)}
            className="inline-flex size-7 items-center justify-center rounded-lg text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer disabled:opacity-50"
            title={t("Test proxy")}
            disabled={isTesting}
          >
            <FlaskConical className={`w-3.5 h-3.5 ${isTesting ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => onEdit(pool)}
            className="inline-flex size-7 items-center justify-center rounded-lg text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
            title={t("Edit")}
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(pool)}
            className="inline-flex size-7 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
            title={t("Delete")}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="list-virtual-item glass-subcard flex flex-col justify-between gap-4 rounded-2xl p-4 sm:p-5 transition-colors hover:border-border">
      <div className="flex items-start gap-3 min-w-0">
        <Checkbox
          checked={selected}
          onChange={(event) => onToggleSelect(pool.id, event.target.checked, event.nativeEvent.shiftKey === true)}
          disabled={disabled}
          aria-label={`Select ${pool.name}`}
          className="mt-1"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="min-w-0 max-w-full truncate text-sm font-semibold text-text-main">{pool.name}</p>
            <Badge variant={getStatusVariant(pool.testStatus)} size="sm" dot>
              {pool.testStatus || "unknown"}
            </Badge>
            <Badge variant={pool.isActive ? "success" : "default"} size="sm">
              {pool.isActive ? t("active") : t("inactive")}
            </Badge>
            {pool.type === "vercel" && <Badge variant="default" size="sm">vercel relay</Badge>}
            {pool.type === "cloudflare" && <Badge variant="default" size="sm">cloudflare relay</Badge>}
            {pool.type === "deno" && <Badge variant="default" size="sm">deno relay</Badge>}
            {pool.type === "netlify" && <Badge variant="default" size="sm">netlify relay</Badge>}
            <Badge variant="default" size="sm">
              {pool.boundConnectionCount || 0} {t("bound")}
            </Badge>
          </div>
          <p className="text-xs font-mono text-text-muted truncate mt-1.5" title={pool.proxyUrl}>{pool.proxyUrl}</p>
          {pool.noProxy ? (
            <p className="text-xs text-text-muted truncate mt-0.5">{t("No proxy")}: {pool.noProxy}</p>
          ) : null}
          <p className="text-[11px] text-text-muted mt-1.5 break-words">
            {t("Last tested")}: {formatDateTime(pool.lastTestedAt)}
            {pool.lastError ? ` · ${pool.lastError}` : ""}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-3 border-t border-border/40">
        <Toggle
          size="sm"
          checked={pool.isActive === true}
          onChange={() => onToggleActive(pool)}
          title={pool.isActive ? t("Disable") : t("Enable")}
        />
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onTest(pool.id)}
            className="inline-flex size-8 items-center justify-center rounded-lg text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer disabled:opacity-50"
            title={t("Test proxy")}
            disabled={isTesting}
          >
            <FlaskConical className={`w-4 h-4 ${isTesting ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => onEdit(pool)}
            className="inline-flex size-8 items-center justify-center rounded-lg text-text-muted hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
            title={t("Edit")}
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(pool)}
            className="inline-flex size-8 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
            title={t("Delete")}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
});

async function runWithConcurrency(items, concurrency, task, onProgress) {
  let done = 0;
  const queue = [...items];
  const workerCount = Math.min(concurrency, Math.max(1, queue.length));
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (queue.length > 0) {
        const item = queue.shift();
        if (item === undefined) break;
        await task(item);
        done += 1;
        if (onProgress) onProgress(done, items.length);
      }
    })
  );
}

export default function ProxyPoolsPage() {
  const { t } = useTranslate();
  const [proxyPools, setProxyPools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showFormModal, setShowFormModal] = useState(false);
  const [showBatchImportModal, setShowBatchImportModal] = useState(false);
  const [showVercelModal, setShowVercelModal] = useState(false);
  const [showCloudflareModal, setShowCloudflareModal] = useState(false);
  const [showDenoModal, setShowDenoModal] = useState(false);
  const [showNetlifyModal, setShowNetlifyModal] = useState(false);
  const [showRelayMenu, setShowRelayMenu] = useState(false);
  const [editingProxyPool, setEditingProxyPool] = useState(null);
  const [formData, setFormData] = useState(normalizeFormData());
  const [batchImportText, setBatchImportText] = useState("");
  const [batchUploadMode, setBatchUploadMode] = useState("replace");
  const [batchFileInfo, setBatchFileInfo] = useState(null);
  const [batchDragOver, setBatchDragOver] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0 });
  const batchFileInputRef = useRef(null);
  const [vercelForm, setVercelForm] = useState({ vercelToken: "", projectName: "vercel-relay" });
  const [cloudflareForm, setCloudflareForm] = useState({ accountId: "", apiToken: "", projectName: "cloudflare-relay" });
  const [denoForm, setDenoForm] = useState({ denoToken: "", orgDomain: "", projectName: "" });
  const [netlifyForm, setNetlifyForm] = useState({ netlifyToken: "", projectName: "netlify-relay" });
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [testingId, setTestingId] = useState(null);
  const [selectedPoolIds, setSelectedIds] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState("grid");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(24);
  const [healthChecking, setHealthChecking] = useState(false);
  const [healthProgress, setHealthProgress] = useState({ current: 0, total: 0 });
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ current: 0, total: 0, label: "" });
  const [confirmState, setConfirmState] = useState(null);
  const relayMenuRef = useRef(null);
  const selectionAnchorRef = useRef(null);
  const notify = useNotificationStore();

  const visiblePools = useMemo(() => {
    const byStatus = statusFilter === "error"
      ? proxyPools.filter((p) => p.testStatus === "error")
      : filterProxyPools(proxyPools, statusFilter);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byStatus;
    return byStatus.filter((p) =>
      String(p.name || "").toLowerCase().includes(q) ||
      String(p.proxyUrl || "").toLowerCase().includes(q) ||
      String(p.type || "").toLowerCase().includes(q) ||
      String(p.lastError || "").toLowerCase().includes(q)
    );
  }, [proxyPools, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(visiblePools.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedPools = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return visiblePools.slice(start, start + pageSize);
  }, [visiblePools, safePage, pageSize]);

  const selectedIds = useMemo(
    () => getVisibleProxyPoolSelection(visiblePools, selectedPoolIds),
    [visiblePools, selectedPoolIds]
  );
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const visiblePoolsRef = useRef([]);
  useEffect(() => { visiblePoolsRef.current = visiblePools; }, [visiblePools]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, searchQuery, pageSize]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (relayMenuRef.current && !relayMenuRef.current.contains(e.target)) {
        setShowRelayMenu(false);
      }
    };
    if (showRelayMenu) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showRelayMenu]);

  const fetchProxyPools = useCallback(async () => {
    try {
      const res = await fetch("/api/proxy-pools?includeUsage=true", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        setProxyPools(data.proxyPools || []);
      }
    } catch (error) {
      console.log("Error fetching proxy pools:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProxyPools();
  }, [fetchProxyPools]);

  const resetForm = () => {
    setEditingProxyPool(null);
    setFormData(normalizeFormData());
  };

  const openCreateModal = () => {
    resetForm();
    setShowFormModal(true);
  };

  const openEditModal = useCallback((proxyPool) => {
    setEditingProxyPool(proxyPool);
    setFormData(normalizeFormData(proxyPool));
    setShowFormModal(true);
  }, []);

  const closeFormModal = () => {
    setShowFormModal(false);
    resetForm();
  };

  const handleSave = async () => {
    const payload = {
      name: formData.name.trim(),
      proxyUrl: formData.proxyUrl.trim(),
      noProxy: formData.noProxy.trim(),
      isActive: formData.isActive === true,
      strictProxy: formData.strictProxy === true,
    };

    if (!payload.name || !payload.proxyUrl) return;

    setSaving(true);
    try {
      const isEdit = !!editingProxyPool;
      const res = await fetch(isEdit ? `/api/proxy-pools/${editingProxyPool.id}` : "/api/proxy-pools", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        await fetchProxyPools();
        closeFormModal();
        notify.success(editingProxyPool ? t("Proxy pool updated") : t("Proxy pool created"));
      } else {
        const data = await res.json();
        notify.error(data.error || t("Failed to save proxy pool"));
      }
    } catch (error) {
      console.log("Error saving proxy pool:", error);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = useCallback((proxyPool) => {
    setConfirmState({
      title: t("Delete Proxy Pool"),
      message: `${t("Delete proxy pool")} "${proxyPool.name}"?`,
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const res = await fetch(`/api/proxy-pools/${proxyPool.id}`, { method: "DELETE" });
          if (res.ok) {
            setProxyPools((prev) => prev.filter((item) => item.id !== proxyPool.id));
            notify.success(t("Proxy pool deleted"));
            return;
          }

          const data = await res.json();
          if (res.status === 409) {
            notify.warning(t("Cannot delete: {count} connection(s) are still using this pool.", { count: data.boundConnectionCount || 0 }));
          } else {
            notify.error(data.error || t("Failed to delete proxy pool"));
          }
        } catch (error) {
          console.log("Error deleting proxy pool:", error);
          notify.error(t("Failed to delete proxy pool"));
        }
      },
    });
  }, [notify, t]);

  const handleTest = useCallback(async (proxyPoolId) => {
    setTestingId(proxyPoolId);
    try {
      const res = await fetch(`/api/proxy-pools/${proxyPoolId}/test`, { method: "POST" });
      const data = await res.json();

      if (!res.ok) {
        notify.error(data.error || t("Failed to test proxy"));
        return;
      }

      await fetchProxyPools();
      notify.success(data.ok ? t("Proxy test passed") : t("Proxy test failed"));
    } catch (error) {
      console.log("Error testing proxy pool:", error);
      notify.error(t("Failed to test proxy"));
    } finally {
      setTestingId(null);
    }
  }, [fetchProxyPools, notify, t]);

  const handleToggleActive = useCallback(async (pool) => {
    const next = !pool.isActive;
    setProxyPools((prev) => prev.map((p) => (p.id === pool.id ? { ...p, isActive: next } : p)));
    try {
      const res = await fetch(`/api/proxy-pools/${pool.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: next }),
      });
      if (!res.ok) {
        setProxyPools((prev) => prev.map((p) => (p.id === pool.id ? { ...p, isActive: pool.isActive } : p)));
        notify.error(t("Failed to update active state"));
      }
    } catch (error) {
      console.log("Error toggling active:", error);
      setProxyPools((prev) => prev.map((p) => (p.id === pool.id ? { ...p, isActive: pool.isActive } : p)));
    }
  }, [notify, t]);

  const allSelected = visiblePools.length > 0 && selectedIds.length === visiblePools.length;
  const pageAllSelected = paginatedPools.length > 0 && paginatedPools.every((p) => selectedSet.has(p.id));

  const toggleSelect = useCallback((id, checked, shiftKey) => {
    const anchorId = selectionAnchorRef.current;
    setSelectedIds((prev) => updateProxyPoolSelection(visiblePoolsRef.current, prev, { id, checked, shiftKey, anchorId }));
    selectionAnchorRef.current = id;
  }, []);

  const toggleSelectPage = () => {
    if (pageAllSelected) {
      const pageIdSet = new Set(paginatedPools.map((p) => p.id));
      setSelectedIds((prev) => prev.filter((id) => !pageIdSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...paginatedPools.map((p) => p.id)])));
    }
    selectionAnchorRef.current = null;
  };

  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : visiblePools.map((pool) => pool.id));
    selectionAnchorRef.current = null;
  };

  const clearSelection = () => {
    setSelectedIds([]);
    selectionAnchorRef.current = null;
  };

  const bulkSetActive = async (isActive) => {
    const targets = selectedIds.length > 0 ? selectedIds : visiblePools.map((p) => p.id);
    if (targets.length === 0) return;
    setBulkBusy(true);
    setBulkProgress({ current: 0, total: targets.length, label: isActive ? t("Activating") : t("Deactivating") });
    try {
      let ok = 0;
      let failed = 0;
      await runWithConcurrency(
        targets,
        8,
        async (id) => {
          try {
            const res = await fetch(`/api/proxy-pools/${id}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ isActive }),
            });
            if (res.ok) ok += 1;
            else failed += 1;
          } catch {
            failed += 1;
          }
        },
        (current, total) => setBulkProgress({ current, total, label: isActive ? t("Activating") : t("Deactivating") })
      );
      await fetchProxyPools();
      notify.success(`${isActive ? t("Activated") : t("Deactivated")} ${ok}${failed ? `, ${t("failed")} ${failed}` : ""}`);
    } finally {
      setBulkBusy(false);
      setBulkProgress({ current: 0, total: 0, label: "" });
    }
  };

  const bulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setConfirmState({
      title: t("Delete Proxy Pools"),
      message: t("Delete {count} proxy pool(s)?", { count: selectedIds.length }),
      onConfirm: async () => {
        const targets = getVisibleProxyPoolSelection(visiblePoolsRef.current, selectedIds);
        setConfirmState(null);
        setBulkBusy(true);
        setBulkProgress({ current: 0, total: targets.length, label: t("Deleting") });
        try {
          let ok = 0;
          let blocked = 0;
          let failed = 0;
          await runWithConcurrency(
            targets,
            8,
            async (id) => {
              try {
                const res = await fetch(`/api/proxy-pools/${id}`, { method: "DELETE" });
                if (res.ok) ok += 1;
                else if (res.status === 409) blocked += 1;
                else failed += 1;
              } catch {
                failed += 1;
              }
            },
            (current, total) => setBulkProgress({ current, total, label: t("Deleting") })
          );
          await fetchProxyPools();
          clearSelection();
          notify.success(`${t("Deleted")} ${ok}${blocked ? `, ${blocked} ${t("bound")}` : ""}${failed ? `, ${failed} ${t("failed")}` : ""}`);
        } finally {
          setBulkBusy(false);
          setBulkProgress({ current: 0, total: 0, label: "" });
        }
      },
    });
  };

  const handleHealthCheck = async () => {
    const targets = selectedIds.length > 0
      ? visiblePools.filter((p) => selectedSet.has(p.id))
      : visiblePools;
    if (targets.length === 0) return;
    setHealthChecking(true);
    setHealthProgress({ current: 0, total: targets.length });
    let alive = 0;
    const deadIds = [];

    await runWithConcurrency(
      targets,
      10,
      async (pool) => {
        try {
          const res = await fetch(`/api/proxy-pools/${pool.id}/test`, { method: "POST" });
          const data = await res.json();
          if (res.ok && data.ok) alive += 1;
          else deadIds.push(pool.id);
        } catch {
          deadIds.push(pool.id);
        }
      },
      (current, total) => setHealthProgress({ current, total })
    );

    await fetchProxyPools();
    setHealthChecking(false);
    setHealthProgress({ current: 0, total: 0 });

    if (deadIds.length > 0) {
      setConfirmState({
        title: t("Disable Dead Proxies"),
        message: `${t("Alive")}: ${alive}, ${t("Dead")}: ${deadIds.length}.\n\n${t("Disable {count} dead proxies?", { count: deadIds.length })}`,
        onConfirm: async () => {
          setConfirmState(null);
          setBulkBusy(true);
          try {
            await runWithConcurrency(deadIds, 8, async (id) => {
              try {
                await fetch(`/api/proxy-pools/${id}`, {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ isActive: false }),
                });
              } catch {}
            });
            await fetchProxyPools();
            notify.success(t("Disabled {count} dead proxies", { count: deadIds.length }));
          } finally {
            setBulkBusy(false);
          }
        },
      });
    } else {
      notify.success(`${t("Health check done")}. ${t("Alive")}: ${alive}, ${t("Dead")}: ${deadIds.length}`);
    }
  };

  useEffect(() => {
    setSelectedIds((prev) => prev.filter((id) => proxyPools.some((p) => p.id === id)));
  }, [proxyPools]);

  const openBatchImportModal = () => {
    setBatchImportText("");
    setBatchFileInfo(null);
    setBatchProgress({ current: 0, total: 0 });
    setShowBatchImportModal(true);
  };

  const closeBatchImportModal = () => {
    if (importing) return;
    setShowBatchImportModal(false);
    setBatchDragOver(false);
  };

  const handleBatchFileLoad = (file) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      notify.error(t("File size exceeds 2 MB limit"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      if (!content.trim()) {
        notify.warning(t("Selected file is empty"));
        return;
      }
      setBatchImportText((prev) => {
        if (batchUploadMode === "append" && prev.trim()) {
          return `${prev.trimEnd()}\n${content}`;
        }
        return content;
      });
      setBatchFileInfo({ name: file.name, size: file.size });
    };
    reader.onerror = () => notify.error(t("Failed to read file"));
    reader.readAsText(file);
  };

  const openVercelModal = () => {
    setVercelForm({ vercelToken: "", projectName: "vercel-relay" });
    setShowVercelModal(true);
  };

  const closeVercelModal = () => {
    if (deploying) return;
    setShowVercelModal(false);
  };

  const openCloudflareModal = () => {
    setCloudflareForm({ accountId: "", apiToken: "", projectName: "cloudflare-relay" });
    setShowCloudflareModal(true);
  };

  const closeCloudflareModal = () => {
    if (deploying) return;
    setShowCloudflareModal(false);
  };

  const openDenoModal = () => {
    setDenoForm({ denoToken: "", orgDomain: "", projectName: "" });
    setShowDenoModal(true);
  };

  const closeDenoModal = () => {
    if (deploying) return;
    setShowDenoModal(false);
  };

  const openNetlifyModal = () => {
    setNetlifyForm({ netlifyToken: "", projectName: "netlify-relay" });
    setShowNetlifyModal(true);
  };

  const closeNetlifyModal = () => {
    if (deploying) return;
    setShowNetlifyModal(false);
  };

  const handleVercelDeploy = async () => {
    if (!vercelForm.vercelToken.trim()) return;
    setDeploying(true);
    try {
      const res = await fetch("/api/proxy-pools/vercel-deploy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(vercelForm),
      });
      const data = await res.json();
      if (res.ok) {
        await fetchProxyPools();
        closeVercelModal();
        notify.success(`${t("Deployed")}: ${data.deployUrl}`);
      } else {
        notify.error(data.error || t("Deploy failed"));
      }
    } catch (error) {
      console.log("Error deploying Vercel relay:", error);
      notify.error(t("Deploy failed"));
    } finally {
      setDeploying(false);
    }
  };

  const handleCloudflareDeploy = async () => {
    if (!cloudflareForm.accountId.trim() || !cloudflareForm.apiToken.trim()) return;
    setDeploying(true);
    try {
      const res = await fetch("/api/proxy-pools/cloudflare-deploy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cloudflareForm),
      });
      const data = await res.json();
      if (res.ok) {
        await fetchProxyPools();
        closeCloudflareModal();
        notify.success(`${t("Deployed")}: ${data.deployUrl}`);
      } else {
        notify.error(data.error || t("Deploy failed"));
      }
    } catch (error) {
      console.log("Error deploying Cloudflare relay:", error);
      notify.error(t("Deploy failed"));
    } finally {
      setDeploying(false);
    }
  };

  const handleDenoDeploy = async () => {
    if (!denoForm.denoToken.trim()) return;
    setDeploying(true);
    try {
      const res = await fetch("/api/proxy-pools/deno-deploy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(denoForm),
      });
      const data = await res.json();
      if (res.ok) {
        await fetchProxyPools();
        closeDenoModal();
        notify.success(`${t("Deployed")}: ${data.deployUrl}`);
      } else {
        notify.error(data.error || t("Deploy failed"));
      }
    } catch (error) {
      console.log("Error deploying Deno relay:", error);
      notify.error(t("Deploy failed"));
    } finally {
      setDeploying(false);
    }
  };

  const handleNetlifyDeploy = async () => {
    if (!netlifyForm.netlifyToken.trim()) return;
    setDeploying(true);
    try {
      const res = await fetch("/api/proxy-pools/netlify-deploy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(netlifyForm),
      });
      const data = await res.json();
      if (res.ok) {
        await fetchProxyPools();
        closeNetlifyModal();
        notify.success(`${t("Deployed")}: ${data.deployUrl}`);
      } else {
        notify.error(data.error || t("Deploy failed"));
      }
    } catch (error) {
      console.log("Error deploying Netlify relay:", error);
      notify.error(t("Deploy failed"));
    } finally {
      setDeploying(false);
    }
  };

  const batchPreview = useMemo(
    () => parseProxyBatchInput(batchImportText, proxyPools),
    [batchImportText, proxyPools]
  );

  const handleBatchImport = async () => {
    if (!batchImportText.trim()) {
      notify.warning(t("Please paste or upload at least one proxy line."));
      return;
    }

    const { entries, duplicates, invalidLines } = batchPreview;
    if (entries.length === 0) {
      if (invalidLines.length > 0) {
        notify.error(t("No valid proxies found ({count} invalid line(s)).", { count: invalidLines.length }));
      } else if (duplicates.length > 0) {
        notify.warning(t("All {count} proxy entries already exist.", { count: duplicates.length }));
      } else {
        notify.warning(t("No valid proxies to import."));
      }
      return;
    }

    setImporting(true);
    setBatchProgress({ current: 0, total: entries.length });
    try {
      let created = 0;
      let failed = 0;
      await runWithConcurrency(
        entries,
        6,
        async (entry) => {
          try {
            const res = await fetch("/api/proxy-pools", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                name: entry.name,
                proxyUrl: entry.proxyUrl,
                noProxy: entry.noProxy || "",
                isActive: true,
              }),
            });
            if (res.ok) created += 1;
            else failed += 1;
          } catch {
            failed += 1;
          }
        },
        (current, total) => setBatchProgress({ current, total })
      );

      await fetchProxyPools();
      setShowBatchImportModal(false);
      setBatchFileInfo(null);
      notify.success(
        `${t("Batch import done")}: ${created} ${t("created")}${duplicates.length ? `, ${duplicates.length} ${t("duplicate skipped")}` : ""}${invalidLines.length ? `, ${invalidLines.length} ${t("invalid skipped")}` : ""}${failed ? `, ${failed} ${t("failed")}` : ""}`
      );
    } catch (error) {
      console.log("Error batch importing proxies:", error);
      notify.error(t("Batch import failed"));
    } finally {
      setImporting(false);
      setBatchProgress({ current: 0, total: 0 });
    }
  };

  const activeCount = useMemo(
    () => proxyPools.filter((pool) => pool.isActive === true).length,
    [proxyPools]
  );

  if (loading) {
    return <ProxyPoolsSkeleton />;
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      <Card padding="sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-text-main uppercase tracking-wide">{t("Proxy Pools & Edge Relays")}</h2>
            <p className="text-xs text-text-muted mt-0.5">{t("Manage proxy servers and edge relays for provider connections.")}</p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center shrink-0">
            <div className="relative" ref={relayMenuRef}>
              <Button
                size="sm"
                variant="secondary"
                icon="rocket_launch"
                onClick={() => setShowRelayMenu(!showRelayMenu)}
                className="w-full sm:w-auto"
              >
                {t("Deploy Relay")}
                {showRelayMenu ? (
                  <ChevronUp className="ml-1 inline w-4 h-4" />
                ) : (
                  <ChevronDown className="ml-1 inline w-4 h-4" />
                )}
              </Button>

              {showRelayMenu && (
                <div className="glass-menu absolute left-0 top-full z-50 mt-2 w-52 rounded-2xl p-1.5 sm:left-auto sm:right-0">
                  <button
                    onClick={() => {
                      openCloudflareModal();
                      setShowRelayMenu(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-text-main transition-colors hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer"
                  >
                    <Cloud className="w-4 h-4 text-orange-500" />
                    Cloudflare Relay
                  </button>
                  <button
                    onClick={() => {
                      openVercelModal();
                      setShowRelayMenu(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-text-main transition-colors hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer"
                  >
                    <UploadCloud className="w-4 h-4 text-blue-500" />
                    Vercel Relay
                  </button>
                  <button
                    onClick={() => {
                      openDenoModal();
                      setShowRelayMenu(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-text-main transition-colors hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer"
                  >
                    <Terminal className="w-4 h-4 text-green-500" />
                    Deno Relay
                  </button>
                  <button
                    onClick={() => {
                      openNetlifyModal();
                      setShowRelayMenu(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-text-main transition-colors hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer"
                  >
                    <Cpu className="w-4 h-4 text-teal-500" />
                    Netlify Relay
                  </button>
                </div>
              )}
            </div>

            <Button size="sm" variant="secondary" icon="upload" onClick={openBatchImportModal}>
              {t("Batch Import")}
            </Button>
            <Button size="sm" icon="add" onClick={openCreateModal}>
              {t("Add Proxy Pool")}
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        <div className="mb-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-text-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("Search proxy name or URL...")}
                className="w-full h-9 pl-8.5 pr-8 text-xs text-text-main glass-input rounded-xl focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main cursor-pointer"
                  aria-label={t("Clear search")}
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs text-text-muted">
              <span>{t("Status")}</span>
              <Select
                size="sm"
                searchable={false}
                value={statusFilter}
                disabled={bulkBusy || healthChecking}
                onChange={(event) => {
                  setStatusFilter(event.target.value);
                  clearSelection();
                }}
                options={[
                  { value: "all", label: t("All") },
                  { value: "enabled", label: t("Enabled") },
                  { value: "disabled", label: t("Disabled") },
                  { value: "error", label: t("Error") },
                ]}
                className="w-28"
              />
            </div>

            <div className="flex items-center gap-1 ml-auto">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`inline-flex size-8 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                  viewMode === "grid"
                    ? "text-primary bg-primary/10"
                    : "text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"
                }`}
                title={t("Grid view")}
              >
                <LayoutGrid className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("compact")}
                className={`inline-flex size-8 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                  viewMode === "compact"
                    ? "text-primary bg-primary/10"
                    : "text-text-muted hover:text-text-main hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"
                }`}
                title={t("Compact view")}
              >
                <List className="size-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            {paginatedPools.length > 0 && (
              <label className="flex items-center gap-1.5 text-text-muted hover:text-primary cursor-pointer select-none">
                <Checkbox
                  checked={pageAllSelected}
                  onChange={toggleSelectPage}
                  disabled={bulkBusy || healthChecking}
                />
                <span>{t("Select page")} ({paginatedPools.length})</span>
              </label>
            )}
            {visiblePools.length > paginatedPools.length && (
              <label className="flex items-center gap-1.5 text-text-muted hover:text-primary cursor-pointer select-none">
                <Checkbox
                  checked={allSelected}
                  onChange={toggleSelectAll}
                  disabled={bulkBusy || healthChecking}
                />
                <span>{allSelected ? t("Unselect all") : `${t("Select all")} (${visiblePools.length})`}</span>
              </label>
            )}
            <Badge variant="default">{t("Total")}: {proxyPools.length}</Badge>
            <Badge variant="success">{t("Active")}: {activeCount}</Badge>
            <span className="text-text-muted">
              {t("Showing")} {paginatedPools.length}/{visiblePools.length} · {t("Shift+click to select a range")}
            </span>
          </div>
        </div>

        {(selectedIds.length > 0 || healthChecking || bulkBusy) && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
            <CheckSquare className="w-4 h-4 text-primary" />
            <span className="text-xs font-medium text-primary">
              {bulkBusy && bulkProgress.total > 0
                ? `${bulkProgress.label} ${bulkProgress.current}/${bulkProgress.total}...`
                : selectedIds.length > 0
                ? `${selectedIds.length} ${t("selected")}`
                : t("Visible pools")}
            </span>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                icon={healthChecking ? "progress_activity" : "health_and_safety"}
                onClick={handleHealthCheck}
                disabled={healthChecking || bulkBusy || visiblePools.length === 0}
              >
                {healthChecking ? `${t("Checking")} ${healthProgress.current}/${healthProgress.total}` : t("Health Check")}
              </Button>
              {selectedIds.length > 0 && (
                <>
                  <Button size="sm" variant="secondary" icon="toggle_on" onClick={() => bulkSetActive(true)} disabled={bulkBusy || healthChecking}>
                    {t("Activate")}
                  </Button>
                  <Button size="sm" variant="secondary" icon="toggle_off" onClick={() => bulkSetActive(false)} disabled={bulkBusy || healthChecking}>
                    {t("Deactivate")}
                  </Button>
                  <Button size="sm" variant="secondary" icon="delete" onClick={bulkDelete} disabled={bulkBusy || healthChecking}>
                    {t("Delete")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={clearSelection} disabled={bulkBusy || healthChecking}>
                    {t("Clear")}
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        {proxyPools.length === 0 ? (
          <div className="text-center py-10">
            <p className="text-text-main font-medium mb-1">{t("No proxy pool entries yet")}</p>
            <p className="text-sm text-text-muted mb-4">
              {t("Create a proxy pool entry, then assign it to connections.")}
            </p>
            <Button icon="add" onClick={openCreateModal}>{t("Add Proxy Pool")}</Button>
          </div>
        ) : visiblePools.length === 0 ? (
          <p className="py-10 text-center text-sm text-text-muted">{t("No proxy pools match this filter.")}</p>
        ) : (
          <>
            <div className={viewMode === "compact" ? "flex flex-col gap-2" : "grid grid-cols-1 md:grid-cols-2 gap-3.5"}>
              {paginatedPools.map((pool) => (
                <ProxyPoolItem
                  key={pool.id}
                  pool={pool}
                  compact={viewMode === "compact"}
                  selected={selectedSet.has(pool.id)}
                  disabled={bulkBusy || healthChecking}
                  isTesting={testingId === pool.id}
                  onToggleSelect={toggleSelect}
                  onToggleActive={handleToggleActive}
                  onTest={handleTest}
                  onEdit={openEditModal}
                  onDelete={handleDelete}
                  t={t}
                />
              ))}
            </div>
            <Pagination
              currentPage={safePage}
              pageSize={pageSize}
              totalItems={visiblePools.length}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              pageSizeOptions={[12, 24, 50, 100]}
              className="mt-4 border-t border-border/40"
            />
          </>
        )}
      </Card>

      <Modal
        isOpen={showBatchImportModal}
        title={t("Batch Import Proxies")}
        onClose={closeBatchImportModal}
        size="lg"
      >
        <div className="flex flex-col gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-medium text-text-main">{t("Proxy List or File Upload")}</label>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={batchFileInputRef}
                  type="file"
                  accept=".txt,.csv,.json,.list,text/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleBatchFileLoad(file);
                    e.target.value = "";
                  }}
                />
                <Select
                  size="xs"
                  searchable={false}
                  value={batchUploadMode}
                  onChange={(e) => setBatchUploadMode(e.target.value)}
                  disabled={importing}
                  options={[
                    { value: "replace", label: t("File: Replace") },
                    { value: "append", label: t("File: Append") },
                  ]}
                  className="w-28"
                />
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => batchFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg text-text-main text-[11px] font-medium hover:text-primary hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Upload className="size-3.5" />
                  <span>{t("Upload .txt / .csv / .json")}</span>
                </button>
              </div>
            </div>

            {batchFileInfo && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-primary/8 border border-primary/20 text-[11px]">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="size-3.5 text-primary shrink-0" />
                  <span className="font-mono truncate text-text-main">{batchFileInfo.name}</span>
                  <span className="text-text-muted shrink-0">({Math.max(1, Math.round(batchFileInfo.size / 1024))} KB)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBatchFileInfo(null)}
                  className="text-text-muted hover:text-text-main cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            )}

            <textarea
              value={batchImportText}
              onChange={(e) => setBatchImportText(e.target.value)}
              onDragOver={(e) => {
                e.preventDefault();
                setBatchDragOver(true);
              }}
              onDragLeave={() => setBatchDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setBatchDragOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleBatchFileLoad(file);
              }}
              disabled={importing}
              placeholder={"http://user:pass@127.0.0.1:7897\nsocks5://user:pass@host:1080\n127.0.0.1:7897:user:pass\n127.0.0.1:8080\nMy Proxy|http://1.2.3.4:8080\n# Drag & drop .txt, .csv, or .json file here"}
              className={`w-full min-h-[180px] py-2.5 px-3 text-xs font-mono text-text-main glass-input rounded-2xl focus:ring-2 focus:ring-primary/30 focus:border-primary/50 focus:outline-none transition-all resize-y ${
                batchDragOver ? "ring-2 ring-primary border-primary bg-primary/5" : ""
              }`}
            />

            <p className="text-[11px] text-text-muted leading-relaxed">
              {t("Supports")} <code className="px-1 py-0.5 rounded bg-surface-2 font-mono">{"protocol://user:pass@host:port"}</code>,{" "}
              <code className="px-1 py-0.5 rounded bg-surface-2 font-mono">host:port:user:pass</code>,{" "}
              <code className="px-1 py-0.5 rounded bg-surface-2 font-mono">host:port</code>,{" "}
              <code className="px-1 py-0.5 rounded bg-surface-2 font-mono">name|proxyUrl</code>, CSV &amp; JSON.
            </p>

            {batchImportText.trim() && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Badge variant="success">{t("Ready")}: {batchPreview.entries.length}</Badge>
                {batchPreview.duplicates.length > 0 && (
                  <Badge variant="default">{t("Duplicates skipped")}: {batchPreview.duplicates.length}</Badge>
                )}
                {batchPreview.invalidLines.length > 0 && (
                  <Badge variant="error">{t("Invalid lines")}: {batchPreview.invalidLines.length}</Badge>
                )}
              </div>
            )}

            {batchPreview.invalidLines.length > 0 && (
              <div className="max-h-24 overflow-y-auto rounded-xl border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-[11px] font-mono text-rose-500 space-y-0.5">
                {batchPreview.invalidLines.slice(0, 8).map((item) => (
                  <div key={`${item.lineNumber}-${item.raw}`} className="truncate">
                    Line {item.lineNumber}: {item.error} ({item.raw})
                  </div>
                ))}
                {batchPreview.invalidLines.length > 8 && (
                  <div>+{batchPreview.invalidLines.length - 8} more invalid line(s)</div>
                )}
              </div>
            )}

            {importing && batchProgress.total > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs text-text-muted">
                  <span>{t("Importing proxies...")}</span>
                  <span className="font-mono">{batchProgress.current} / {batchProgress.total}</span>
                </div>
                <div className="h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-200"
                    style={{ width: `${Math.round((batchProgress.current / batchProgress.total) * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              fullWidth
              onClick={handleBatchImport}
              disabled={batchPreview.entries.length === 0 || importing}
            >
              {importing
                ? `${t("Importing")} ${batchProgress.current}/${batchProgress.total}...`
                : `${t("Import")} ${batchPreview.entries.length || ""} ${batchPreview.entries.length === 1 ? t("Proxy") : t("Proxies")}`.trim()}
            </Button>
            <Button fullWidth variant="ghost" onClick={closeBatchImportModal} disabled={importing}>
              {t("Cancel")}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={showVercelModal} title={t("Deploy Vercel Relay")} onClose={closeVercelModal}>
        <div className="flex flex-col gap-4">
          <div className="rounded-lg bg-blue-500/5 border border-blue-500/10 p-3 flex flex-col gap-1.5">
            <p className="text-sm text-text-main font-medium">{t("What is Vercel Relay?")}</p>
            <p className="text-xs text-text-muted">
              {t("Deploys an edge relay function to Vercel. All AI provider requests will be forwarded through Vercel's edge network, masking your real IP from providers.")}
            </p>
            <ul className="text-xs text-text-muted list-disc pl-4 space-y-0.5">
              <li>Your IP is replaced by Vercel&apos;s dynamic edge IPs (hundreds of IPs across 20+ global regions)</li>
              <li>Vercel serves millions of apps — providers can&apos;t block Vercel IPs without affecting legitimate traffic</li>
              <li>Free tier: 100GB bandwidth/month, 500K edge invocations</li>
              <li>Deploy multiple relays on different accounts for more IP diversity</li>
            </ul>
          </div>
          <Input
            label={t("Vercel API Token")}
            value={vercelForm.vercelToken}
            onChange={(e) => setVercelForm((prev) => ({ ...prev, vercelToken: e.target.value }))}
            placeholder="your-vercel-api-token"
            hint={<>Token is used once for deployment and not stored. <a href="https://vercel.com/account/tokens" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Get token →</a></>}
            type="password"
          />
          <Input
            label={t("Project Name")}
            value={vercelForm.projectName}
            onChange={(e) => setVercelForm((prev) => ({ ...prev, projectName: e.target.value }))}
            placeholder="my-relay"
            hint={t("Unique name for your Vercel project. Leave empty for auto-generated name.")}
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button fullWidth onClick={handleVercelDeploy} disabled={!vercelForm.vercelToken.trim() || deploying}>
              {deploying ? t("Deploying... (may take ~1 min)") : t("Deploy")}
            </Button>
            <Button fullWidth variant="ghost" onClick={closeVercelModal} disabled={deploying}>
              {t("Cancel")}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={showCloudflareModal} title={t("Deploy Cloudflare Relay")} onClose={closeCloudflareModal}>
        <div className="flex flex-col gap-4">
          <div className="rounded-lg bg-orange-500/5 border border-orange-500/10 p-3 flex flex-col gap-1.5">
            <p className="text-sm text-text-main font-medium">{t("What is Cloudflare Relay?")}</p>
            <p className="text-xs text-text-muted">
              {t("Deploys a Cloudflare Worker as a proxy relay. All AI provider requests will be forwarded through Cloudflare's global edge network.")}
            </p>
            <ul className="text-xs text-text-muted list-disc pl-4 space-y-0.5">
              <li>High performance global routing and IP masking via Cloudflare Workers</li>
              <li>Free tier: 100,000 requests per day</li>
              <li>Requires Cloudflare Account ID and a Workers API Token (Edit Workers permission)</li>
            </ul>
          </div>
          <Input
            label={t("Account ID")}
            value={cloudflareForm.accountId}
            onChange={(e) => setCloudflareForm((prev) => ({ ...prev, accountId: e.target.value }))}
            placeholder="your-cloudflare-account-id"
            hint={t("Found on the right side of the Cloudflare dashboard overview page.")}
          />
          <Input
            label={t("API Token")}
            value={cloudflareForm.apiToken}
            onChange={(e) => setCloudflareForm((prev) => ({ ...prev, apiToken: e.target.value }))}
            placeholder="your-cloudflare-api-token"
            hint={<>Requires &quot;Workers Scripts: Edit&quot; permission. <a href="https://dash.cloudflare.com/profile/api-tokens" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Get token →</a></>}
            type="password"
          />
          <Input
            label={t("Worker Name")}
            value={cloudflareForm.projectName}
            onChange={(e) => setCloudflareForm((prev) => ({ ...prev, projectName: e.target.value }))}
            placeholder="my-relay"
            hint={t("Unique name for your Cloudflare Worker. Leave empty for auto-generated name.")}
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button fullWidth onClick={handleCloudflareDeploy} disabled={!cloudflareForm.accountId.trim() || !cloudflareForm.apiToken.trim() || deploying}>
              {deploying ? t("Deploying...") : t("Deploy Worker")}
            </Button>
            <Button fullWidth variant="ghost" onClick={closeCloudflareModal} disabled={deploying}>
              {t("Cancel")}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={showDenoModal} title={t("Deploy Deno Relay")} onClose={closeDenoModal}>
        <div className="flex flex-col gap-4">
          <div className="rounded-lg bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 p-3 flex flex-col gap-1.5">
            <p className="text-sm text-text-main font-medium">{t("What is Deno Relay?")}</p>
            <p className="text-xs text-text-muted">
              {t("Deploys a relay worker to Deno Deploy's global edge network. All AI provider requests are forwarded through Deno's edge, masking your real IP.")}
            </p>
            <ul className="text-xs text-text-muted list-disc pl-4 space-y-0.5">
              <li>Deno Deploy v2 runs on a high-performance global edge network</li>
              <li>Free tier: 1M requests &amp; 100GiB outbound traffic per month</li>
              <li>No per-request CPU time limits</li>
            </ul>
          </div>
          <Input
            label={t("Deno Deploy API Token")}
            value={denoForm.denoToken}
            onChange={(e) => setDenoForm((prev) => ({ ...prev, denoToken: e.target.value }))}
            placeholder="ddo_xxxxxxxxxxxxxxxx"
            hint={t("Token is used once for deployment, not stored. Found in Organization Settings.")}
            type="password"
          />
          <Input
            label={t("Organization Domain")}
            value={denoForm.orgDomain}
            onChange={(e) => setDenoForm((prev) => ({ ...prev, orgDomain: e.target.value }))}
            placeholder="your-org.deno.net"
            hint={t("Organization's default domain.")}
          />
          <Input
            label={t("App Name")}
            value={denoForm.projectName}
            onChange={(e) => setDenoForm((prev) => ({ ...prev, projectName: e.target.value }))}
            placeholder="deno-relay"
            hint={t("Unique app name. Leave empty for auto-generated name.")}
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button fullWidth onClick={handleDenoDeploy} disabled={!denoForm.denoToken.trim() || !denoForm.orgDomain.trim() || deploying}>
              {deploying ? t("Deploying...") : t("Deploy Relay")}
            </Button>
            <Button fullWidth variant="ghost" onClick={closeDenoModal} disabled={deploying}>
              {t("Cancel")}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={showNetlifyModal} title={t("Deploy Netlify Relay")} onClose={closeNetlifyModal}>
        <div className="flex flex-col gap-4">
          <div className="rounded-lg bg-teal-500/5 border border-teal-500/10 p-3 flex flex-col gap-1.5">
            <p className="text-sm text-text-main font-medium">{t("What is Netlify Relay?")}</p>
            <p className="text-xs text-text-muted">
              {t("Deploys a serverless relay function to Netlify's global edge network. All AI provider requests are forwarded through Netlify's edge, masking your real IP.")}
            </p>
            <ul className="text-xs text-text-muted list-disc pl-4 space-y-0.5">
              <li>Runs on Netlify Functions with a 60-second execution limit and streaming support</li>
              <li>Free tier: 125,000 function invocations and 100GB bandwidth per month</li>
            </ul>
          </div>
          <Input
            label={t("Netlify API Token")}
            value={netlifyForm.netlifyToken}
            onChange={(e) => setNetlifyForm((prev) => ({ ...prev, netlifyToken: e.target.value }))}
            placeholder="nfp_xxxxxxxxxxxxxxxx"
            hint={<>Token is used once for deployment and not stored. <a href="https://app.netlify.com/user/applications#personal-access-tokens" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Get token →</a></>}
            type="password"
          />
          <Input
            label={t("Site Name")}
            value={netlifyForm.projectName}
            onChange={(e) => setNetlifyForm((prev) => ({ ...prev, projectName: e.target.value }))}
            placeholder="netlify-relay"
            hint={t("Unique site name (lowercase letters, numbers, hyphens).")}
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button fullWidth onClick={handleNetlifyDeploy} disabled={!netlifyForm.netlifyToken.trim() || deploying}>
              {deploying ? t("Deploying... (may take ~1 min)") : t("Deploy")}
            </Button>
            <Button fullWidth variant="ghost" onClick={closeNetlifyModal} disabled={deploying}>
              {t("Cancel")}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showFormModal}
        title={editingProxyPool ? t("Edit Proxy Pool") : t("Add Proxy Pool")}
        onClose={closeFormModal}
      >
        <div className="flex flex-col gap-4">
          <Input
            label={t("Name")}
            value={formData.name}
            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="Office Proxy"
          />
          <Input
            label={t("Proxy URL")}
            value={formData.proxyUrl}
            onChange={(e) => setFormData((prev) => ({ ...prev, proxyUrl: e.target.value }))}
            placeholder="http://127.0.0.1:7897"
          />
          <Input
            label={t("No Proxy")}
            value={formData.noProxy}
            onChange={(e) => setFormData((prev) => ({ ...prev, noProxy: e.target.value }))}
            placeholder="localhost,127.0.0.1,.internal"
            hint={t("Comma-separated hosts/domains to bypass proxy")}
          />

          <div className="flex flex-col gap-3 rounded-lg border border-border/50 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium text-sm">{t("Active")}</p>
              <p className="text-xs text-text-muted">{t("Inactive pools are ignored by runtime resolution.")}</p>
            </div>
            <Toggle
              checked={formData.isActive === true}
              onChange={() => setFormData((prev) => ({ ...prev, isActive: !prev.isActive }))}
              disabled={saving}
            />
          </div>

          <div className="flex flex-col gap-3 rounded-lg border border-border/50 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium text-sm">{t("Strict Proxy")}</p>
              <p className="text-xs text-text-muted">{t("Fail request if proxy is unreachable instead of falling back to direct.")}</p>
            </div>
            <Toggle
              checked={formData.strictProxy === true}
              onChange={() => setFormData((prev) => ({ ...prev, strictProxy: !prev.strictProxy }))}
              disabled={saving}
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              fullWidth
              onClick={handleSave}
              disabled={!formData.name.trim() || !formData.proxyUrl.trim() || saving}
            >
              {saving ? t("Saving...") : t("Save")}
            </Button>
            <Button fullWidth variant="ghost" onClick={closeFormModal} disabled={saving}>
              {t("Cancel")}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        isOpen={!!confirmState}
        onClose={() => setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title || t("Confirm")}
        message={confirmState?.message}
        variant="danger"
      />
    </div>
  );
}
