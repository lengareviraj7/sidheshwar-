"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { Search, TrendingUp, Users, X, ArrowUpRight } from "lucide-react";
import { PortfolioProfitSummary } from "@/lib/profit-summary";
import { usePrivacy } from "./PrivacyContext";

interface ProfitBreakdownModalProps {
  isOpen: boolean;
  onClose: () => void;
  summary: PortfolioProfitSummary;
  onSelectCustomer?: (customerId: string) => void;
}

export default function ProfitBreakdownModal({
  isOpen,
  onClose,
  summary,
  onSelectCustomer,
}: ProfitBreakdownModalProps) {
  const { maskINR, maskCount } = usePrivacy();
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState<"all" | "active" | "closed">("all");
  const [searchQuery, setSearchQuery] = useState("");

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

  const filteredRows = useMemo(() => {
    return summary.customerRows.filter((row) => {
      if (tab === "active" && row.activeLoansCount === 0) return false;
      if (tab === "closed" && row.activeLoansCount > 0) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          row.customerName.toLowerCase().includes(q) ||
          row.mobileNumber.toLowerCase().includes(q) ||
          row.address.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [summary.customerRows, tab, searchQuery]);

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl border border-emerald-500/35 bg-[#121217] text-white shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#16161d] px-4 sm:px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300">
              <TrendingUp className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-serif text-sm sm:text-base font-bold text-white">
                Total Interest &amp; Profit Breakdown (All Customers)
              </h3>
              <p className="text-[11px] text-neutral-400">
                Realized profit collected + pending accrued interest across active and settled accounts
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Top KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-4 border-b border-white/[0.08] bg-black/30 shrink-0">
          <div className="rounded-xl border border-emerald-500/40 bg-gradient-to-br from-emerald-500/20 via-emerald-500/5 to-transparent p-3">
            <span className="text-[10px] font-bold uppercase text-emerald-300 block">
              Total Interest Profit
            </span>
            <span className="font-mono text-lg font-bold text-white mt-0.5 block">
              {maskINR(summary.totalInterestProfitRupees)}
            </span>
            <span className="text-[10px] text-neutral-400">
              From {maskCount(summary.customerRows.length)} customer(s)
            </span>
          </div>

          <div className="rounded-xl border border-white/10 bg-black/40 p-3">
            <span className="text-[10px] font-bold uppercase text-emerald-400 block">
              Collected (In Hand)
            </span>
            <span className="font-mono text-lg font-bold text-emerald-300 mt-0.5 block">
              {maskINR(summary.realizedInterestRupees)}
            </span>
            <span className="text-[10px] text-neutral-400">Realized cash &amp; UPI</span>
          </div>

          <div className="rounded-xl border border-white/10 bg-black/40 p-3">
            <span className="text-[10px] font-bold uppercase text-amber-300 block">
              Pending Receivable
            </span>
            <span className="font-mono text-lg font-bold text-amber-300 mt-0.5 block">
              {maskINR(summary.pendingInterestRupees)}
            </span>
            <span className="text-[10px] text-neutral-400">Accrued on active loans</span>
          </div>

          <div className="rounded-xl border border-white/10 bg-black/40 p-3">
            <span className="text-[10px] font-bold uppercase text-luxury-gold block">
              Est. Monthly Earning
            </span>
            <span className="font-mono text-lg font-bold text-luxury-gold-bright mt-0.5 block">
              {maskINR(summary.monthlyRunRateRupees)}
              <span className="text-[10px] text-neutral-400 font-normal">/mo</span>
            </span>
            <span className="text-[10px] text-neutral-400">
              On {maskINR(summary.activeRemainingPrincipalRupees)} active
            </span>
          </div>
        </div>

        {/* Filters & Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 border-b border-white/[0.08] bg-[#14141a] shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {[
              { id: "all", label: `All Customers (${summary.customerRows.length})` },
              {
                id: "active",
                label: `Active Earning (${summary.customerRows.filter((r) => r.activeLoansCount > 0).length})`,
              },
              {
                id: "closed",
                label: `Fully Closed (${summary.customerRows.filter((r) => r.activeLoansCount === 0).length})`,
              },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as any)}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                  tab === t.id
                    ? "bg-emerald-500 text-black"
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
              placeholder="Search customer, phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-black/60 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>
        </div>

        {/* Customer Profit Table */}
        <div className="flex-1 overflow-y-auto">
          {filteredRows.length === 0 ? (
            <div className="py-14 text-center text-neutral-400 space-y-2">
              <Users className="h-8 w-8 mx-auto text-neutral-600" />
              <p className="text-sm font-semibold text-white">No customer profit records found</p>
              <p className="text-xs">Issue Girvi loans or adjust your filter to view customer earnings.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#16161d] border-b border-white/[0.08] text-neutral-400 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-3 py-2.5 text-center">Loans</th>
                    <th className="px-3 py-2.5 text-right">Principal Lent</th>
                    <th className="px-3 py-2.5 text-right text-emerald-400">Collected Int.</th>
                    <th className="px-3 py-2.5 text-right text-amber-300">Pending Int.</th>
                    <th className="px-3 py-2.5 text-right text-emerald-300">Total Profit</th>
                    <th className="px-4 py-2.5 text-right text-luxury-gold">Monthly Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] font-mono">
                  {filteredRows.map((row) => (
                    <tr
                      key={row.customerId}
                      onClick={() => {
                        if (onSelectCustomer) {
                          onSelectCustomer(row.customerId);
                          onClose();
                        }
                      }}
                      className="hover:bg-white/[0.04] transition cursor-pointer"
                      title="Click to view customer Khata ledger"
                    >
                      <td className="px-4 py-2.5 font-sans">
                        <div className="flex items-center gap-1.5 font-bold text-white">
                          <span className="truncate">{row.customerName}</span>
                          {onSelectCustomer && (
                            <ArrowUpRight className="h-3 w-3 text-neutral-500 shrink-0" />
                          )}
                        </div>
                        <p className="text-[10px] font-mono text-neutral-400">
                          {row.mobileNumber} • {row.address}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span className="rounded bg-white/5 border border-white/10 px-1.5 py-0.5 text-[10px] text-neutral-200">
                          {maskCount(row.activeLoansCount)} act / {maskCount(row.closedLoansCount)} cls
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right text-neutral-300">
                        {maskINR(row.originalPrincipalRupees)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-emerald-400">
                        {maskINR(row.realizedInterestRupees)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-amber-300">
                        {maskINR(row.pendingInterestRupees)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-emerald-300">
                        {maskINR(row.totalInterestProfitRupees)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-luxury-gold">
                        {maskINR(row.monthlyRunRateRupees)}/mo
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer Totals */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#16161d] px-4 py-3 text-xs font-mono shrink-0">
          <span className="text-neutral-400 font-sans">
            Showing {filteredRows.length} of {summary.customerRows.length} customer(s) • Total Principal Lent:{" "}
            <strong className="text-white">{maskINR(summary.totalPrincipalLentRupees)}</strong>
          </span>
          <span className="font-bold text-emerald-300">
            Total Profit: {maskINR(summary.totalInterestProfitRupees)}
          </span>
        </div>
      </div>
    </div>,
    document.body
  );
}
