"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  ArchiveRestore,
  CheckCircle2,
  Download,
  History,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { usePrivacy } from "./PrivacyContext";

interface DeletedEntry {
  id: string;
  _id: string;
  entityType: "customer" | "loan" | "payment";
  entityId: string;
  title: string;
  subtitle?: string;
  amountRupees: number;
  customerName?: string;
  customerPhone?: string;
  loanNumber?: string;
  receiptNumber?: string;
  snapshot: Record<string, any>;
  status: "deleted" | "restored";
  deletedByName?: string;
  deletedAt: string;
  restoredAt?: string;
  restoredByName?: string;
}

interface DeletedHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRestored?: () => void;
}

export default function DeletedHistoryModal({
  isOpen,
  onClose,
  onRestored,
}: DeletedHistoryModalProps) {
  const { maskINR } = usePrivacy();
  const [mounted, setMounted] = useState(false);
  const [records, setRecords] = useState<DeletedEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [filterTab, setFilterTab] = useState<"all" | "customer" | "loan" | "payment" | "restored">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const showToast = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3500);
  };

  const fetchDeleted = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/finance/deleted", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to load deleted history");
      setRecords(data.records || []);
    } catch (err: any) {
      setError(err.message || "Failed to load deleted history");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) fetchDeleted();
  }, [isOpen, fetchDeleted]);

  const handleRestore = async (rec: DeletedEntry) => {
    const id = rec.id || rec._id;
    if (!confirm(`Restore "${rec.title}" back into active ERP records?`)) return;
    try {
      setBusyId(id);
      setError(null);
      const res = await fetch(`/api/finance/deleted/${id}/restore`, { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Restore failed");
      showToast(data.message || `Restored "${rec.title}" ✅`);
      await fetchDeleted();
      if (onRestored) onRestored();
      window.dispatchEvent(new CustomEvent("sj-refresh-data"));
    } catch (err: any) {
      alert(err.message || "Restore failed");
    } finally {
      setBusyId(null);
    }
  };

  const handlePurge = async (rec: DeletedEntry) => {
    const id = rec.id || rec._id;
    if (
      !confirm(
        `Permanently remove "${rec.title}" from Deleted History? This backup cannot be recovered afterward.`
      )
    ) {
      return;
    }
    try {
      setBusyId(id);
      setError(null);
      const res = await fetch(`/api/finance/deleted/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to purge backup");
      showToast(data.message || "Removed permanently");
      await fetchDeleted();
      if (onRestored) onRestored();
    } catch (err: any) {
      alert(err.message || "Failed to remove backup");
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadSingleBackup = (rec: DeletedEntry) => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), records: [rec] }, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `backup_${rec.entityType}_${rec.loanNumber || rec.receiptNumber || rec.entityId}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch("/api/finance/deleted", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Import failed");
      showToast(data.message || "Backup imported ✅");
      await fetchDeleted();
      if (onRestored) onRestored();
    } catch (err: any) {
      alert(err.message || "Invalid JSON backup file");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const filteredRecords = records.filter((r) => {
    if (filterTab === "restored") {
      if (r.status !== "restored") return false;
    } else if (filterTab !== "all") {
      if (r.entityType !== filterTab || r.status !== "deleted") return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        r.title?.toLowerCase().includes(q) ||
        r.subtitle?.toLowerCase().includes(q) ||
        r.customerName?.toLowerCase().includes(q) ||
        r.customerPhone?.toLowerCase().includes(q) ||
        r.loanNumber?.toLowerCase().includes(q) ||
        r.receiptNumber?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const pendingCount = records.filter((r) => r.status === "deleted").length;
  const restoredCount = records.filter((r) => r.status === "restored").length;

  const formatISTDateTime = (iso?: string) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  };

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-2xl border border-rose-500/35 bg-[#121217] text-white shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#16161d] px-4 sm:px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300">
              <ArchiveRestore className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-serif text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <span>Deleted Entry History &amp; Backup</span>
                {pendingCount > 0 && (
                  <span className="rounded-full bg-rose-500/25 border border-rose-500/50 px-2 py-0.5 text-[10px] font-mono text-rose-200">
                    {pendingCount} recoverable
                  </span>
                )}
              </h3>
              <p className="text-[11px] text-neutral-400">
                Every deleted customer, Girvi loan, or payment receipt is backed up here for restore or JSON export
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportBackup}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-200 transition cursor-pointer"
              title="Import a previously exported .json backup file"
            >
              <Upload className="h-3.5 w-3.5 text-amber-300" />
              <span className="hidden sm:inline">Import Backup</span>
            </button>
            <a
              href="/api/finance/deleted?format=json"
              download
              className="inline-flex items-center gap-1 rounded-xl border border-luxury-gold/40 bg-luxury-gold/15 hover:bg-luxury-gold hover:text-black px-2.5 py-1.5 text-[11px] font-bold text-luxury-gold transition"
              title="Download complete Deleted History JSON backup"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Backup All (.json)</span>
            </a>
            <button
              type="button"
              onClick={fetchDeleted}
              disabled={loading}
              className="rounded-xl border border-white/10 bg-white/5 p-1.5 text-neutral-300 hover:text-white transition"
              title="Refresh"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white transition"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Toast */}
        {successMsg && (
          <div className="bg-emerald-600/90 text-white text-xs font-bold py-2 px-4 text-center flex items-center justify-center gap-2 shrink-0">
            <CheckCircle2 className="h-4 w-4" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Filter Tabs & Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 sm:px-5 py-3 border-b border-white/[0.08] bg-black/30 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {[
              { id: "all", label: `All (${records.length})` },
              { id: "customer", label: "Customers" },
              { id: "loan", label: "Girvi Loans" },
              { id: "payment", label: "Receipts" },
              { id: "restored", label: `Restored (${restoredCount})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterTab(t.id as any)}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                  filterTab === t.id
                    ? "bg-luxury-gold text-black"
                    : "bg-white/5 text-neutral-300 hover:bg-white/10"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-56">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-500" />
            <input
              type="text"
              placeholder="Search name, loan, receipt..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-black/60 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:border-luxury-gold focus:outline-none"
            />
          </div>
        </div>

        {/* Records List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5">
          {loading ? (
            <div className="py-12 text-center text-neutral-400 text-xs">
              <div className="inline-block h-6 w-6 rounded-full border-2 border-luxury-gold border-t-transparent animate-spin mb-2" />
              <p>Loading deleted backup history...</p>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-center text-xs text-rose-300">
              {error}
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="py-14 text-center space-y-2 text-neutral-400">
              <History className="h-8 w-8 mx-auto text-neutral-600" />
              <p className="text-sm font-semibold text-white">No deleted entries found</p>
              <p className="text-xs max-w-sm mx-auto">
                Whenever a customer, Girvi loan, or payment receipt is deleted, its full snapshot is saved here so you can restore or export a backup anytime.
              </p>
            </div>
          ) : (
            filteredRecords.map((rec) => {
              const id = rec.id || rec._id;
              const isRestored = rec.status === "restored";
              const isBusy = busyId === id;

              return (
                <div
                  key={id}
                  className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                    isRestored
                      ? "border-emerald-500/25 bg-emerald-950/10"
                      : "border-white/10 bg-black/45 hover:border-white/20"
                  }`}
                >
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider border ${
                          rec.entityType === "customer"
                            ? "bg-blue-500/20 text-blue-300 border-blue-500/40"
                            : rec.entityType === "loan"
                            ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                            : "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                        }`}
                      >
                        {rec.entityType === "customer"
                          ? "Customer"
                          : rec.entityType === "loan"
                          ? "Girvi Loan"
                          : "Receipt"}
                      </span>

                      {isRestored ? (
                        <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                          Restored ✅
                        </span>
                      ) : (
                        <span className="rounded bg-rose-500/20 border border-rose-500/40 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-300">
                          Deleted
                        </span>
                      )}

                      <span className="font-bold text-xs sm:text-sm text-white truncate">
                        {rec.title}
                      </span>
                    </div>

                    {rec.subtitle && (
                      <p className="text-[11px] text-neutral-300 truncate">{rec.subtitle}</p>
                    )}

                    <p className="text-[10px] font-mono text-neutral-400">
                      Deleted {formatISTDateTime(rec.deletedAt)}
                      {rec.deletedByName ? ` by ${rec.deletedByName}` : ""}
                      {isRestored && rec.restoredAt
                        ? ` • Restored ${formatISTDateTime(rec.restoredAt)}${
                            rec.restoredByName ? ` by ${rec.restoredByName}` : ""
                          }`
                        : ""}
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <span className="font-mono text-sm font-bold text-amber-300 mr-1">
                      {maskINR(rec.amountRupees)}
                    </span>

                    {!isRestored && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRestore(rec)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1.5 text-[11px] font-bold text-white transition disabled:opacity-50 cursor-pointer"
                        title="Restore this entry back into active ERP records"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{isBusy ? "Restoring..." : "Restore"}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDownloadSingleBackup(rec)}
                      className="rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 p-1.5 text-neutral-300 hover:text-white transition cursor-pointer"
                      title="Download JSON backup of this entry"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handlePurge(rec)}
                      className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-400 hover:bg-rose-600 hover:text-white transition cursor-pointer disabled:opacity-50"
                      title="Permanently delete backup from history"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
