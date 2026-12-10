"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  CheckSquare,
  Download,
  PackageCheck,
  RotateCcw,
  Search,
  Square,
  X,
  ArrowUpRight,
} from "lucide-react";
import { CollateralStockRow, CollateralStockSummary } from "@/lib/stock-summary";
import { usePrivacy } from "./PrivacyContext";

interface CollateralStockModalProps {
  isOpen: boolean;
  onClose: () => void;
  stock: CollateralStockSummary;
  onSelectCustomerLoan?: (customerId: string, loanId: string) => void;
}

const AUDIT_STORAGE_KEY = "sj_stock_audit_checked_v1";

export default function CollateralStockModal({
  isOpen,
  onClose,
  stock,
  onSelectCustomerLoan,
}: CollateralStockModalProps) {
  const { maskINR, maskWeight, maskCount } = usePrivacy();
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState<"active" | "gold" | "silver" | "overdue" | "closed">("active");
  const [searchQuery, setSearchQuery] = useState("");
  const [verifiedMap, setVerifiedMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setMounted(true);
    try {
      const saved = localStorage.getItem(AUDIT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") setVerifiedMap(parsed);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const saveVerifiedMap = (next: Record<string, boolean>) => {
    setVerifiedMap(next);
    try {
      localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };

  const toggleVerify = (rowKey: string) => {
    const next = { ...verifiedMap };
    if (next[rowKey]) delete next[rowKey];
    else next[rowKey] = true;
    saveVerifiedMap(next);
  };

  const resetAudit = () => {
    if (!confirm("Reset all physical locker audit checkmarks?")) return;
    saveVerifiedMap({});
  };

  const filteredRows = useMemo(() => {
    return stock.rows.filter((r) => {
      if (tab === "active" && r.isClosed) return false;
      if (tab === "gold" && (r.isClosed || r.metalType !== "gold")) return false;
      if (tab === "silver" && (r.isClosed || r.metalType !== "silver")) return false;
      if (tab === "overdue" && (r.isClosed || !r.isOverdue)) return false;
      if (tab === "closed" && !r.isClosed) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          r.customerName.toLowerCase().includes(q) ||
          r.customerPhone.toLowerCase().includes(q) ||
          r.loanNumber.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.purity.toLowerCase().includes(q) ||
          (r.identificationMark || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [stock.rows, tab, searchQuery]);

  const activeRows = useMemo(() => stock.rows.filter((r) => !r.isClosed), [stock.rows]);
  const verifiedActiveCount = useMemo(
    () => activeRows.filter((r) => verifiedMap[r.rowKey]).length,
    [activeRows, verifiedMap]
  );

  const filteredWeightTotals = useMemo(() => {
    let gross = 0;
    let net = 0;
    let qty = 0;
    for (const r of filteredRows) {
      gross += r.grossWeight;
      net += r.netWeight;
      qty += r.quantity;
    }
    return {
      gross: Math.round(gross * 1000) / 1000,
      net: Math.round(net * 1000) / 1000,
      qty,
    };
  }, [filteredRows]);

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-5xl max-h-[92dvh] flex flex-col rounded-2xl border border-luxury-gold/40 bg-[#121217] text-white shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#16161d] px-4 sm:px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300">
              <PackageCheck className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-serif text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <span>Mortgaged Gold &amp; Silver Stock Check (गहाण माल साठा)</span>
              </h3>
              <p className="text-[11px] text-neutral-400">
                Verify pledged ornaments in locker • Audit progress:{" "}
                <strong className="text-emerald-300 font-mono">
                  {verifiedActiveCount} / {activeRows.length}
                </strong>{" "}
                active items checked
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {verifiedActiveCount > 0 && (
              <button
                type="button"
                onClick={resetAudit}
                className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-200 transition cursor-pointer"
                title="Clear physical verification checkboxes"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Reset Audit</span>
              </button>
            )}
            <a
              href="/api/export/finance-stock"
              download
              className="inline-flex items-center gap-1 rounded-xl border border-luxury-gold/40 bg-luxury-gold/15 hover:bg-luxury-gold hover:text-black px-2.5 py-1.5 text-[11px] font-bold text-luxury-gold transition"
              title="Download Mortgaged Stock Register (.xlsx)"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Stock Excel (.xlsx)</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white transition"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 p-4 border-b border-white/[0.08] bg-black/30 shrink-0">
          <div className="rounded-xl border border-amber-400/40 bg-gradient-to-br from-amber-500/20 via-amber-500/5 to-transparent p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase text-amber-300">🪙 Gold In Locker</span>
              <span className="text-[10px] font-mono text-amber-200">
                {maskCount(stock.goldActive.itemCount)} pcs
              </span>
            </div>
            <p className="font-mono text-lg font-bold text-white mt-1">
              {maskWeight(stock.goldActive.grossWeight, 3, "g")}
            </p>
            <p className="text-[10px] font-mono text-neutral-300 mt-0.5">
              Net: {maskWeight(stock.goldActive.netWeight, 3, "g")} • Loan:{" "}
              {maskINR(stock.goldActive.remainingPrincipalRupees)}
            </p>
          </div>

          <div className="rounded-xl border border-slate-400/35 bg-gradient-to-br from-slate-400/15 via-slate-500/5 to-transparent p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase text-slate-200">🥈 Silver In Locker</span>
              <span className="text-[10px] font-mono text-slate-300">
                {maskCount(stock.silverActive.itemCount)} pcs
              </span>
            </div>
            <p className="font-mono text-lg font-bold text-white mt-1">
              {maskWeight(stock.silverActive.grossWeight, 3, "g")}
            </p>
            <p className="text-[10px] font-mono text-neutral-300 mt-0.5">
              Net: {maskWeight(stock.silverActive.netWeight, 3, "g")} • Loan:{" "}
              {maskINR(stock.silverActive.remainingPrincipalRupees)}
            </p>
          </div>

          <div className="rounded-xl border border-rose-500/35 bg-rose-950/20 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase text-rose-300">🚨 Overdue Stock</span>
              <span className="text-[10px] font-mono text-rose-300">
                {maskCount(stock.overdueActive.loanCount)} loan(s)
              </span>
            </div>
            <p className="font-mono text-lg font-bold text-rose-200 mt-1">
              {maskWeight(stock.overdueActive.grossWeight, 3, "g")}
            </p>
            <p className="text-[10px] font-mono text-neutral-300 mt-0.5">
              {maskCount(stock.overdueActive.itemCount)} pcs • Due:{" "}
              {maskINR(stock.overdueActive.totalDueRupees)}
            </p>
          </div>

          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase text-emerald-300">✅ Released / Closed</span>
              <span className="text-[10px] font-mono text-emerald-300">
                {maskCount(stock.releasedClosed.loanCount)} loan(s)
              </span>
            </div>
            <p className="font-mono text-lg font-bold text-emerald-200 mt-1">
              {maskWeight(stock.releasedClosed.grossWeight, 3, "g")}
            </p>
            <p className="text-[10px] font-mono text-neutral-400 mt-0.5">
              {maskCount(stock.releasedClosed.itemCount)} pcs returned to customers
            </p>
          </div>
        </div>

        {/* Filter Tabs & Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 border-b border-white/[0.08] bg-[#14141a] shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {[
              { id: "active", label: `In Locker (${activeRows.length})` },
              {
                id: "gold",
                label: `🪙 Gold (${activeRows.filter((r) => r.metalType === "gold").length})`,
              },
              {
                id: "silver",
                label: `🥈 Silver (${activeRows.filter((r) => r.metalType === "silver").length})`,
              },
              {
                id: "overdue",
                label: `🚨 Overdue (${activeRows.filter((r) => r.isOverdue).length})`,
              },
              {
                id: "closed",
                label: `✅ Returned (${stock.rows.filter((r) => r.isClosed).length})`,
              },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as any)}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                  tab === t.id
                    ? "bg-luxury-gold text-black"
                    : "bg-white/5 text-neutral-300 hover:bg-white/10"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-500" />
            <input
              type="text"
              placeholder="Search ornament, tag, loan, customer..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-black/60 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:border-luxury-gold focus:outline-none"
            />
          </div>
        </div>

        {/* Stock Register Table */}
        <div className="flex-1 overflow-y-auto">
          {filteredRows.length === 0 ? (
            <div className="py-14 text-center text-neutral-400 space-y-2">
              <PackageCheck className="h-8 w-8 mx-auto text-neutral-600" />
              <p className="text-sm font-semibold text-white">No pledged items in this view</p>
              <p className="text-xs">Issue a Girvi loan or switch tabs to inspect other stock.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#16161d] border-b border-white/[0.08] text-neutral-400 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="px-3 py-2.5 text-center">Audit</th>
                    <th className="px-3 py-2.5">Ornament &amp; Purity</th>
                    <th className="px-3 py-2.5">Packet / Tag</th>
                    <th className="px-3 py-2.5 text-center">Qty</th>
                    <th className="px-3 py-2.5 text-right">Gross Wt</th>
                    <th className="px-3 py-2.5 text-right">Net Wt</th>
                    <th className="px-3 py-2.5">Customer &amp; Loan</th>
                    <th className="px-3 py-2.5 text-right">Loan / Due</th>
                    <th className="px-3 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {filteredRows.map((row: CollateralStockRow) => {
                    const isChecked = Boolean(verifiedMap[row.rowKey]);
                    return (
                      <tr
                        key={row.rowKey}
                        className={`transition-colors ${
                          isChecked ? "bg-emerald-950/15" : "hover:bg-white/[0.03]"
                        }`}
                      >
                        <td className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => toggleVerify(row.rowKey)}
                            className="inline-flex items-center justify-center text-neutral-300 hover:text-emerald-400 cursor-pointer"
                            title={isChecked ? "Verified in locker" : "Mark as verified in locker"}
                          >
                            {isChecked ? (
                              <CheckSquare className="h-4 w-4 text-emerald-400" />
                            ) : (
                              <Square className="h-4 w-4 text-neutral-500" />
                            )}
                          </button>
                        </td>

                        <td className="px-3 py-2.5">
                          <div className="font-bold text-white flex items-center gap-1.5">
                            <span>{row.metalType === "gold" ? "🪙" : "🥈"}</span>
                            <span className="truncate max-w-[160px]">{row.description}</span>
                          </div>
                          <span className="text-[10px] font-mono text-luxury-gold">
                            {row.metalType.toUpperCase()} • {row.purity}
                          </span>
                        </td>

                        <td className="px-3 py-2.5 font-mono text-[11px] text-neutral-300">
                          {row.identificationMark || "—"}
                        </td>

                        <td className="px-3 py-2.5 text-center font-mono text-neutral-200">
                          {maskCount(row.quantity)}
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono font-bold text-amber-300">
                          {maskWeight(row.grossWeight, 3, "g")}
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono text-neutral-300">
                          {maskWeight(row.netWeight, 3, "g")}
                        </td>

                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (onSelectCustomerLoan && row.customerId) {
                                onSelectCustomerLoan(row.customerId, row.loanId);
                                onClose();
                              }
                            }}
                            className="text-left group cursor-pointer"
                            title="Open customer & loan"
                          >
                            <div className="font-bold text-white group-hover:text-luxury-gold flex items-center gap-1">
                              <span className="truncate max-w-[140px]">{row.customerName}</span>
                              <ArrowUpRight className="h-3 w-3 text-neutral-500 shrink-0" />
                            </div>
                            <span className="text-[10px] font-mono text-neutral-400 block">
                              {row.loanNumber} • {row.mortgageDate}
                            </span>
                          </button>
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono">
                          <span className="font-bold text-white block">
                            {row.isClosed ? maskINR(row.originalPrincipalRupees) : maskINR(row.totalDueRupees)}
                          </span>
                          <span className="text-[10px] text-neutral-400 block">
                            Prin: {maskINR(row.isClosed ? row.originalPrincipalRupees : row.remainingPrincipalRupees)}
                          </span>
                        </td>

                        <td className="px-3 py-2.5 text-center">
                          {row.isClosed ? (
                            <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                              Returned
                            </span>
                          ) : row.isOverdue ? (
                            <span className="rounded bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[9px] font-bold uppercase text-rose-300">
                              Overdue
                            </span>
                          ) : (
                            <span className="rounded bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                              In Locker
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#16161d] px-4 py-3 text-xs font-mono shrink-0">
          <span className="text-neutral-300">
            Showing {filteredRows.length} row(s) • {maskCount(filteredWeightTotals.qty)} pcs
          </span>
          <span className="text-amber-300 font-bold">
            Gross: {maskWeight(filteredWeightTotals.gross, 3, "g")} • Net:{" "}
            {maskWeight(filteredWeightTotals.net, 3, "g")}
          </span>
        </div>
      </div>
    </div>,
    document.body
  );
}
