"use client";

import React, { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Calculator,
  Calendar,
  IndianRupee,
  RotateCcw,
  Sparkles,
  X,
  ArrowRight,
  Info,
} from "lucide-react";
import {
  addMonthsClamped,
  calculateMortgageInterest,
  formatDate,
  formatINR,
  getDaysInMonth,
  getTodayIST,
  MortgageResult,
  parseDate,
} from "@/lib/mortgage-engine";
import InterestControls from "./InterestControls";

interface MortgageCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyToNewLoan?: (values: {
    mortgageDate: string;
    principalRupees: string;
    monthlyRate: string;
    interestMode: "yearly_compound" | "simple";
  }) => void;
}

function shiftMonthsBack(baseDateStr: string, monthsBack: number, daysBack = 0): string {
  const parsed = parseDate(baseDateStr);
  const d = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day - daysBack));
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  if (monthsBack === 0) return formatDate({ year: y, month: m, day });
  const totalMonths = 12 * y + (m - 1) - monthsBack;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12 + 1;
  return formatDate({
    year: targetYear,
    month: targetMonth,
    day: Math.min(day, getDaysInMonth(targetYear, targetMonth)),
  });
}

function formatReadableDate(dateStr: string): string {
  try {
    const { year, month, day } = parseDate(dateStr);
    return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return dateStr;
  }
}

/**
 * Built-in Siddheshwar Gold Mortgage Calculator mirroring
 * siddheshwar-jewelers-mortgage.vercel.app (tier rules, 12-month compounding,
 * simple interest, As-Of date simulator, and year-by-year breakdown).
 */
export default function MortgageCalculatorModal({
  isOpen,
  onClose,
  onApplyToNewLoan,
}: MortgageCalculatorModalProps) {
  const [mounted, setMounted] = useState(false);
  const todayIST = getTodayIST();

  const [asOfDate, setAsOfDate] = useState(todayIST);
  const [mortgageDate, setMortgageDate] = useState("");
  const [principalStr, setPrincipalStr] = useState("");
  const [rateStr, setRateStr] = useState("2");
  const [interestMode, setInterestMode] = useState<"yearly_compound" | "simple">("yearly_compound");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MortgageResult | null>(null);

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

  const demoScenarios = useMemo(() => {
    return [
      {
        id: "compound-13m",
        title: "13th Month Compound",
        badge: "₹20k • 3% • 13 mo",
        mortgageDate: shiftMonthsBack(todayIST, 13, 0),
        principal: "20000",
        rate: "3",
        mode: "yearly_compound" as const,
      },
      {
        id: "multiyear-29m",
        title: "Multi-Year (+0.5 Tier)",
        badge: "₹50k • 2% • 29.5 mo",
        mortgageDate: shiftMonthsBack(todayIST, 29, 10),
        principal: "50000",
        rate: "2",
        mode: "yearly_compound" as const,
      },
      {
        id: "short-min-1m",
        title: "Min 1-Month Rule",
        badge: "₹35k • 2.5% • 14 days",
        mortgageDate: shiftMonthsBack(todayIST, 0, 14),
        principal: "35000",
        rate: "2.5",
        mode: "yearly_compound" as const,
      },
      {
        id: "simple-16d-tier",
        title: "Simple (16+ Days)",
        badge: "₹1L • 2% • 5 mo Simple",
        mortgageDate: shiftMonthsBack(todayIST, 4, 20),
        principal: "100000",
        rate: "2",
        mode: "simple" as const,
      },
    ];
  }, [todayIST]);

  const runCalculation = (
    mDate: string,
    pStr: string,
    aDate: string,
    rStr: string,
    mode: "yearly_compound" | "simple"
  ) => {
    setError(null);
    const p = parseFloat(pStr);
    const r = parseFloat(rStr);
    if (!mDate) {
      setError("Please select the mortgage date.");
      setResult(null);
      return;
    }
    if (!pStr.trim() || isNaN(p) || p <= 0) {
      setError("Please enter a valid principal amount strictly greater than ₹0.");
      setResult(null);
      return;
    }
    if (!rStr.trim() || isNaN(r) || r <= 0) {
      setError("Please enter a valid monthly interest rate greater than 0%.");
      setResult(null);
      return;
    }
    try {
      const calc = calculateMortgageInterest({
        mortgageDate: mDate,
        principalRupees: p,
        asOfDate: aDate || todayIST,
        monthlyRate: r,
        interestMode: mode,
      });
      setResult(calc);
    } catch (err: any) {
      setError(err?.message || "Failed to calculate interest.");
      setResult(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runCalculation(mortgageDate, principalStr, asOfDate, rateStr, interestMode);
  };

  const handleShiftAsOf = (monthsAhead: number | null) => {
    const base = mortgageDate || todayIST;
    const nextAsOf =
      monthsAhead === null ? todayIST : formatDate(addMonthsClamped(parseDate(base), monthsAhead));
    setAsOfDate(nextAsOf);
    if (result && mortgageDate && principalStr) {
      runCalculation(mortgageDate, principalStr, nextAsOf, rateStr, interestMode);
    }
  };

  const handleClear = () => {
    setMortgageDate("");
    setPrincipalStr("");
    setRateStr("2");
    setInterestMode("yearly_compound");
    setAsOfDate(todayIST);
    setError(null);
    setResult(null);
  };

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-2xl border border-luxury-gold/40 bg-[#121217] text-white shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#16161d] px-4 sm:px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-luxury-gold/20 border border-luxury-gold/40 text-luxury-gold">
              <Calculator className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-serif text-sm sm:text-base font-bold text-white">
                Siddheshwar Mortgage Calculator
              </h3>
              <p className="text-[11px] text-neutral-400">
                Exact Girvi Interest Engine • Tier Months &amp; 12-Month Compounding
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

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Quick Sample Presets */}
          <div className="rounded-xl border border-luxury-gold/25 bg-luxury-gold/5 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-luxury-gold flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Quick Test Scenarios</span>
              </span>
              <span className="text-[10px] text-neutral-400">1-tap verify rules</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {demoScenarios.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    setMortgageDate(sc.mortgageDate);
                    setPrincipalStr(sc.principal);
                    setRateStr(sc.rate);
                    setInterestMode(sc.mode);
                    setAsOfDate(todayIST);
                    runCalculation(sc.mortgageDate, sc.principal, todayIST, sc.rate, sc.mode);
                  }}
                  className="rounded-xl border border-white/10 bg-black/50 hover:border-luxury-gold/50 hover:bg-luxury-gold/10 p-2 text-left transition cursor-pointer"
                >
                  <span className="block text-[11px] font-bold text-white truncate">{sc.title}</span>
                  <span className="block text-[10px] font-mono text-amber-300 mt-0.5 truncate">{sc.badge}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Calculator Form */}
          <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-white/10 bg-black/35 p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Mortgage Date */}
              <div>
                <label className="block text-[10px] sm:text-xs font-bold uppercase text-neutral-300 mb-1">
                  Mortgage Date (कर्ज तारीख) *
                </label>
                <input
                  type="date"
                  required
                  max={asOfDate || todayIST}
                  value={mortgageDate}
                  onChange={(e) => setMortgageDate(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-xs font-medium text-white focus:border-luxury-gold focus:outline-none"
                />
              </div>

              {/* As-Of Date (Payoff Simulator) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] sm:text-xs font-bold uppercase text-neutral-300">
                    As-Of Date (हिशोब तारीख)
                  </label>
                  <span className="text-[10px] font-semibold text-amber-300">IST</span>
                </div>
                <input
                  type="date"
                  min={mortgageDate || undefined}
                  value={asOfDate}
                  onChange={(e) => setAsOfDate(e.target.value)}
                  className="w-full rounded-xl border border-amber-500/30 bg-black/60 px-3 py-2 text-xs font-medium text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Date Simulator Quick Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] uppercase font-bold text-neutral-400 mr-1 flex items-center gap-1">
                <Calendar className="h-3 w-3 text-luxury-gold" /> Simulate:
              </span>
              <button
                type="button"
                onClick={() => handleShiftAsOf(null)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                  asOfDate === todayIST
                    ? "bg-luxury-gold/25 border-luxury-gold text-luxury-gold-bright"
                    : "bg-white/5 border-white/10 text-neutral-300 hover:bg-white/10"
                }`}
              >
                Today ({formatReadableDate(todayIST)})
              </button>
              {[6, 13, 25].map((mo) => (
                <button
                  key={mo}
                  type="button"
                  onClick={() => handleShiftAsOf(mo)}
                  className="px-2.5 py-1 rounded-lg text-[10px] font-bold border bg-white/5 border-white/10 text-neutral-300 hover:bg-white/10 transition cursor-pointer"
                >
                  +{mo} mo {mortgageDate ? "from Loan" : "from Today"}
                </button>
              ))}
            </div>

            {/* Principal Amount */}
            <div>
              <label className="block text-[10px] sm:text-xs font-bold uppercase text-amber-300 mb-1">
                Principal Amount (मुद्दल रक्कम ₹) *
              </label>
              <div className="relative">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-neutral-400">
                  <IndianRupee className="h-4 w-4" />
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="1"
                  required
                  placeholder="e.g. 20000"
                  value={principalStr}
                  onChange={(e) => setPrincipalStr(e.target.value)}
                  className="w-full rounded-xl border border-amber-500/40 bg-black/60 pl-9 pr-3 py-2.5 text-sm font-mono font-bold text-amber-300 placeholder:text-neutral-600 focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Shared Rate Presets + Custom Rate + Yearly Compound / Simple Selector */}
            <InterestControls
              rate={rateStr}
              onRateChange={(val) => {
                setRateStr(val);
                if (result && mortgageDate && principalStr) {
                  runCalculation(mortgageDate, principalStr, asOfDate, val, interestMode);
                }
              }}
              interestMode={interestMode}
              onInterestModeChange={(mode) => {
                setInterestMode(mode);
                if (result && mortgageDate && principalStr) {
                  runCalculation(mortgageDate, principalStr, asOfDate, rateStr, mode);
                }
              }}
            />

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 rounded-xl bg-gradient-to-r from-luxury-gold via-luxury-gold-bright to-luxury-gold-dark py-2.5 px-4 text-xs font-bold text-black shadow-gold-glow hover:brightness-105 active:scale-[0.99] transition cursor-pointer"
              >
                Calculate Interest
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 py-2.5 px-3.5 text-xs font-semibold text-neutral-300 flex items-center gap-1.5 transition cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            </div>
          </form>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          {/* Result & Year-by-Year Breakdown */}
          {result && (
            <div className="rounded-2xl border border-luxury-gold/40 bg-gradient-to-b from-amber-950/20 to-black/50 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-neutral-400 block">
                    Total Amount Due (एकूण बाकी)
                  </span>
                  <span className="font-mono text-2xl font-bold text-luxury-gold-bright">
                    {formatINR(result.totalDueRupees)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-neutral-400 block">
                    Total Interest Accrued
                  </span>
                  <span className="font-mono text-lg font-bold text-rose-300">
                    {formatINR(result.interestRupees)}
                  </span>
                </div>
              </div>

              {/* Formula Pill */}
              <div className="rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-center font-mono text-xs text-neutral-200">
                {formatINR(result.principalRupees)} × {result.monthlyRate}% × {result.chargeableMonths} mo ={" "}
                <strong className="text-amber-300">{formatINR(result.interestRupees)}</strong> interest
              </div>

              {result.interestMode === "yearly_compound" && result.chargeableMonths === 12 && (
                <p className="text-[11px] text-amber-200 bg-amber-950/40 border border-amber-500/30 rounded-lg px-3 py-1.5 text-center">
                  1 full year completed — from the 13th month onward,{" "}
                  <strong>{formatINR(result.totalDueRupees)}</strong> becomes the new capital.
                </p>
              )}

              {/* Summary Grid */}
              <div className="rounded-xl border border-white/10 bg-black/40 divide-y divide-white/[0.06] text-xs">
                <div className="flex justify-between px-3 py-2">
                  <span className="text-neutral-400">Mortgage Date → As-Of Date</span>
                  <span className="font-mono font-semibold text-white">
                    {formatReadableDate(result.mortgageDate)} → {formatReadableDate(result.asOfDate)}
                  </span>
                </div>
                <div className="flex justify-between px-3 py-2">
                  <span className="text-neutral-400">Elapsed Period</span>
                  <span className="font-semibold text-white">{result.elapsedDescription}</span>
                </div>
                <div className="flex justify-between px-3 py-2">
                  <span className="text-neutral-400">Chargeable Months</span>
                  <span className="font-mono font-bold text-amber-300">
                    {result.chargeableMonths} {result.chargeableMonths === 1 ? "month" : "months"}
                  </span>
                </div>
                <div className="flex justify-between px-3 py-2">
                  <span className="text-neutral-400">Interest Method &amp; Rate</span>
                  <span className="font-semibold text-white">
                    {result.interestMode === "yearly_compound" ? "Yearly Compounding" : "Simple Interest"} @{" "}
                    {result.monthlyRate}% / mo
                  </span>
                </div>
              </div>

              {/* Year-by-Year Compounding Breakdown */}
              {result.yearlyBreakdown.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-luxury-gold-champagne block">
                    Year-by-Year Breakdown
                  </span>
                  <div className="overflow-x-auto rounded-xl border border-white/10 bg-black/40">
                    <table className="w-full text-left text-[11px] font-mono">
                      <thead className="bg-white/[0.04] text-neutral-400 uppercase text-[10px]">
                        <tr>
                          <th className="px-3 py-2">Year</th>
                          <th className="px-3 py-2 text-right">Months</th>
                          <th className="px-3 py-2 text-right">Starting Capital</th>
                          <th className="px-3 py-2 text-right text-rose-300">Interest</th>
                          <th className="px-3 py-2 text-right text-amber-300">Ending Capital</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {result.yearlyBreakdown.map((yr) => (
                          <tr key={yr.year}>
                            <td className="px-3 py-2 font-bold text-white">Year {yr.year}</td>
                            <td className="px-3 py-2 text-right text-neutral-300">{yr.months} mo</td>
                            <td className="px-3 py-2 text-right text-neutral-200">
                              {formatINR(yr.startingPrincipalRupees)}
                            </td>
                            <td className="px-3 py-2 text-right text-rose-300">
                              {formatINR(yr.interestRupees)}
                            </td>
                            <td className="px-3 py-2 text-right font-bold text-amber-300">
                              {formatINR(yr.endingAmountRupees)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Apply to New Loan Button */}
              {onApplyToNewLoan && (
                <button
                  type="button"
                  onClick={() => {
                    onApplyToNewLoan({
                      mortgageDate: result.mortgageDate,
                      principalRupees: String(result.principalRupees),
                      monthlyRate: String(result.monthlyRate),
                      interestMode: result.interestMode,
                    });
                    onClose();
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-bold text-white transition cursor-pointer"
                >
                  <span>Use These Terms in Issue Loan Form</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          )}

          {/* Tier Rules Footer */}
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-[11px] text-neutral-400 flex items-start gap-2">
            <Info className="h-4 w-4 text-luxury-gold shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-neutral-200">Siddheshwar Tier Rules:</p>
              <p>
                &lt; 1 month = <strong className="text-white">1.0 month</strong> minimum • 0–5 extra days ={" "}
                <strong className="text-white">+0 mo</strong> • 6–15 extra days ={" "}
                <strong className="text-white">+0.5 mo</strong> • 16+ extra days ={" "}
                <strong className="text-white">+1.0 mo</strong> • Yearly Compound capitalizes every 12 months.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
