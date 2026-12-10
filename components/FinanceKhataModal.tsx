"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Phone,
  MessageCircle,
  FileText,
  MessageSquare,
  X,
  Plus,
  Minus,
  CheckCircle2,
  Printer,
  Landmark,
  Trash2,
} from "lucide-react";
import { usePrivacy } from "./PrivacyContext";
import { calculateLoanLedger, calculateMortgageInterest, formatINR, getTodayIST } from "@/lib/mortgage-engine";
import InterestControls from "./InterestControls";

export interface FinanceKhataCustomer {
  id: string;
  name: string;
  phone: string;
  address?: string;
  loanId?: string;
}

interface FinanceKhataModalProps {
  customer: FinanceKhataCustomer | null;
  isOpen: boolean;
  onClose: () => void;
  onSelectLoanToPay?: (loan: any) => void;
  onDataChanged?: () => void;
}

interface PassbookEntry {
  id: string;
  type: "gave" | "got";
  amountRupees: number;
  date: string;
  sortTime: number;
  title: string;
  subtitle: string;
  runningBalanceRupees: number;
}

/**
 * Gold & Silver Finance Customer History Passbook Modal.
 * Mirrors Udhari Khata History ergonomics (chronological You Gave / You Got + Running Balance + PDF Report + WhatsApp + SMS),
 * while remaining 100% isolated from Showroom Sales & Udhari (/api/finance/* only).
 */
export default function FinanceKhataModal({
  customer,
  isOpen,
  onClose,
  onDataChanged,
}: FinanceKhataModalProps) {
  const { maskINR } = usePrivacy();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  const [activeLoans, setActiveLoans] = useState<any[]>([]);
  const [closedLoans, setClosedLoans] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [scopeLoanId, setScopeLoanId] = useState<string | null>(null);

  // Sub-modals inside Passbook
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [isGaveOpen, setIsGaveOpen] = useState(false);
  const [isGotOpen, setIsGotOpen] = useState(false);

  // Form states: YOU GAVE ₹ (Issue New Girvi Loan)
  const isGaveSubmittingRef = useRef(false);
  const [gaveSubmitting, setGaveSubmitting] = useState(false);
  const [gavePrincipal, setGavePrincipal] = useState("");
  const [gaveRate, setGaveRate] = useState("2");
  const [gaveInterestMode, setGaveInterestMode] = useState<"yearly_compound" | "simple">("yearly_compound");
  const [gaveDate, setGaveDate] = useState(getTodayIST());
  const [gaveItemName, setGaveItemName] = useState("");
  const [gaveMetal, setGaveMetal] = useState<"gold" | "silver">("gold");
  const [gavePurity, setGavePurity] = useState("22K");
  const [gaveWeight, setGaveWeight] = useState("");
  const [gavePacketTag, setGavePacketTag] = useState("");
  const [gaveDueDate, setGaveDueDate] = useState("");
  const [gaveNotes, setGaveNotes] = useState("");

  // Form states: YOU GOT ₹ (Strict Interest-First Loan Collection)
  const isGotSubmittingRef = useRef(false);
  const [gotSubmitting, setGotSubmitting] = useState(false);
  const [gotLoanId, setGotLoanId] = useState("");
  const [gotAmount, setGotAmount] = useState("");
  const [gotInterestPortion, setGotInterestPortion] = useState("");
  const [gotPrincipalPortion, setGotPrincipalPortion] = useState("");
  const [gotMode, setGotMode] = useState<"cash" | "online">("cash");
  const [gotDate, setGotDate] = useState(getTodayIST());
  const [gotNotes, setGotNotes] = useState("");

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setScopeLoanId(customer?.loanId || null);
    }
  }, [isOpen, customer?.loanId, customer?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isReportOpen) setIsReportOpen(false);
        else if (isGaveOpen) setIsGaveOpen(false);
        else if (isGotOpen) setIsGotOpen(false);
        else onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isReportOpen, isGaveOpen, isGotOpen, onClose]);

  const showToast = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3500);
  };

  const fetchFinanceKhata = useCallback(async () => {
    if (!customer?.id) return;
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/finance/customers/${encodeURIComponent(customer.id)}`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to load Gold Finance history");
      }
      setActiveLoans(data.activeLoans || []);
      setClosedLoans(data.closedLoans || []);
      setPayments(data.payments || []);
    } catch (err: any) {
      setError(err.message || "Failed to load Gold Finance history");
    } finally {
      setLoading(false);
    }
  }, [customer?.id]);

  useEffect(() => {
    if (isOpen && customer?.id) {
      fetchFinanceKhata();
    }
  }, [isOpen, customer?.id, fetchFinanceKhata]);

  const allLoans = useMemo(() => [...activeLoans, ...closedLoans], [activeLoans, closedLoans]);

  // Scoped loans & payments (either single selected loan or all loans for customer)
  const scopedLoans = useMemo(
    () => (scopeLoanId ? allLoans.filter((l) => (l.id || l._id) === scopeLoanId) : allLoans),
    [allLoans, scopeLoanId]
  );

  const scopedPayments = useMemo(
    () =>
      scopeLoanId
        ? payments.filter((p) => (p.loanId?._id || p.loanId)?.toString() === scopeLoanId)
        : payments,
    [payments, scopeLoanId]
  );

  const focusedLoanMeta = useMemo(
    () => (scopeLoanId ? allLoans.find((l) => (l.id || l._id) === scopeLoanId) : null),
    [allLoans, scopeLoanId]
  );

  // Scoped Totals & Chronological Passbook with Running Balance
  const { passbookEntries, totals } = useMemo(() => {
    const raw: Omit<PassbookEntry, "runningBalanceRupees">[] = [];
    let sumOriginalPrin = 0;
    let sumAccruedInt = 0;
    let sumUnpaidInt = 0;
    let sumRemPrin = 0;
    let sumPaid = 0;

    for (const loan of scopedLoans) {
      const lId = (loan.id || loan._id).toString();
      const origPrin = loan.originalPrincipalRupees || 0;
      const totalAccruedInt = loan.totalAccruedInterestRupees ?? loan.accruedInterestRupees ?? 0;
      const isClosed = loan.status === "closed";

      sumOriginalPrin += origPrin;
      sumAccruedInt += totalAccruedInt;
      if (!isClosed) {
        sumUnpaidInt += loan.accruedInterestRupees || 0;
        sumRemPrin += loan.currentOutstandingPrincipalRupees ?? origPrin;
      }

      const itemName = loan.pledgedItems?.[0]?.description || "Gold/Silver Ornament";
      const wt = loan.totalPledgedGrossWeight ? ` (${loan.totalPledgedGrossWeight}g)` : "";
      const mDate = (loan.mortgageDate || loan.createdAt || "").slice(0, 10);
      const mTime = new Date(mDate).getTime();
      const modeLabel = loan.interestMode === "simple" ? "Simple" : "Yearly";
      const chMonths = loan.calcEngineDetails?.chargeableMonths;

      raw.push({
        id: `fl_${lId}`,
        type: "gave",
        amountRupees: origPrin,
        date: mDate,
        sortTime: isNaN(mTime) ? 0 : mTime,
        title: `Girvi Loan ${loan.loanNumber} • ${itemName}${wt}`,
        subtitle: `Principal @ ${loan.monthlyRate || 2}%/mo (${modeLabel})${
          loan.elapsedDescription
            ? ` • ${loan.elapsedDescription}${chMonths ? ` (${chMonths} mo)` : ""}`
            : ""
        }`,
      });

      if (totalAccruedInt > 0) {
        const nowTime = Date.now();
        raw.push({
          id: `fl_int_${lId}`,
          type: "gave",
          amountRupees: Math.round(totalAccruedInt * 100) / 100,
          date: getTodayIST(),
          sortTime: nowTime - 1000, // Accrued interest up to today sits at today's date
          title: `Interest Accrued (${loan.loanNumber})`,
          subtitle: `${loan.elapsedDescription || "To date"}${chMonths ? ` (${chMonths} mo)` : ""} @ ${loan.monthlyRate || 2}%/mo (${modeLabel})${
            !isClosed && (loan.accruedInterestRupees || 0) === 0
              ? " • Fully Recovered ✅"
              : !isClosed
              ? ` • Due: ${formatINR(loan.accruedInterestRupees || 0)}`
              : ""
          }`,
        });
      }
    }

    for (const pay of scopedPayments) {
      const amt = pay.totalAmountRupees || 0;
      sumPaid += amt;
      const loanNum = pay.loanId?.loanNumber || "Loan";
      const pDate = (pay.paymentDate || pay.createdAt || "").slice(0, 10);
      const cTime = pay.createdAt ? new Date(pay.createdAt).getTime() : new Date(pDate).getTime();

      raw.push({
        id: `fp_${pay.id || pay._id}`,
        type: "got",
        amountRupees: amt,
        date: pDate,
        sortTime: isNaN(cTime) ? 0 : cTime,
        title: `Receipt ${pay.receiptNumber} (${loanNum})`,
        subtitle: `व्याज: ${formatINR(pay.interestAppliedRupees || 0)} + मुद्दल: ${formatINR(
          pay.principalAppliedRupees || 0
        )} • ${(pay.paymentMethod || "cash").toUpperCase()}`,
      });
    }

    // Chronological order (date first, then timestamp tiebreaker) to match calculateLoanLedger
    raw.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.sortTime - b.sortTime;
    });

    const round2 = (n: number) => Math.round(n * 100) / 100;
    let running = 0;
    const chronological: PassbookEntry[] = raw.map((ev) => {
      if (ev.type === "gave") running += ev.amountRupees;
      else running = Math.max(0, running - ev.amountRupees);
      return {
        ...ev,
        runningBalanceRupees: round2(running),
      };
    });

    const totalGave = round2(sumOriginalPrin + sumAccruedInt);
    const totalGot = round2(sumPaid);
    const totalDue = Math.max(0, round2(sumRemPrin + sumUnpaidInt));

    return {
      passbookEntries: [...chronological].reverse(),
      totals: {
        originalPrincipal: round2(sumOriginalPrin),
        accruedInterest: round2(sumAccruedInt),
        unpaidInterest: round2(sumUnpaidInt),
        remainingPrincipal: round2(sumRemPrin),
        totalGave,
        totalGot,
        totalDue,
      },
    };
  }, [scopedLoans, scopedPayments]);

  // Helper to compute exact ledger numbers for any active loan as of targetDate
  const getLoanAsOfMetrics = useCallback(
    (loanObj: any, asOf: string) => {
      if (!loanObj) return null;
      const lId = (loanObj.id || loanObj._id).toString();
      const lPays = payments
        .filter((p) => (p.loanId?._id || p.loanId)?.toString() === lId)
        .map((p) => ({
          paymentDate: p.paymentDate,
          totalAmountPaise: p.totalAmountPaise ?? Math.round((p.totalAmountRupees || 0) * 100),
          principalAppliedPaise: p.principalAppliedPaise,
          interestAppliedPaise: p.interestAppliedPaise,
          receiptNumber: p.receiptNumber,
          createdAt: p.createdAt,
        }));

      try {
        return calculateLoanLedger({
          mortgageDate: loanObj.mortgageDate,
          originalPrincipalRupees: loanObj.originalPrincipalRupees || 0,
          asOfDate: asOf || getTodayIST(),
          monthlyRate: loanObj.monthlyRate || 2,
          interestMode: loanObj.interestMode || "yearly_compound",
          payments: lPays,
        });
      } catch {
        return null;
      }
    },
    [payments]
  );

  const selectedGotLoan = useMemo(
    () => activeLoans.find((l) => (l.id || l._id) === gotLoanId) || activeLoans[0] || null,
    [activeLoans, gotLoanId]
  );

  const selectedGotLedger = useMemo(
    () => (selectedGotLoan ? getLoanAsOfMetrics(selectedGotLoan, gotDate || getTodayIST()) : null),
    [selectedGotLoan, gotDate, getLoanAsOfMetrics]
  );

  const openGotSubModal = (preferredLoan?: any) => {
    const target = preferredLoan || (scopeLoanId ? activeLoans.find((l) => (l.id || l._id) === scopeLoanId) : null) || activeLoans[0];
    if (!target) return;
    const today = getTodayIST();
    const lId = (target.id || target._id).toString();
    setGotLoanId(lId);
    setGotDate(today);
    setGotMode("cash");
    setGotNotes("");

    const m = getLoanAsOfMetrics(target, today);
    const unpaidInt = m?.unpaidInterestRupees ?? target.accruedInterestRupees ?? 0;
    const remPrin = m?.outstandingPrincipalRupees ?? target.currentOutstandingPrincipalRupees ?? 0;
    const initialAmt = unpaidInt > 0 ? unpaidInt : Math.min(1000, remPrin);
    const intApplied = Math.min(initialAmt, unpaidInt);
    const prinApplied = Math.min(Math.max(0, initialAmt - intApplied), remPrin);

    setGotAmount(String(Math.round(initialAmt * 100) / 100));
    setGotInterestPortion(String(Math.round(intApplied * 100) / 100));
    setGotPrincipalPortion(String(Math.round(prinApplied * 100) / 100));
    setIsGotOpen(true);
  };

  const applyGotTotal = (rawTotalStr: string, loanOverride?: any, dateOverride?: string) => {
    setGotAmount(rawTotalStr);
    const loanTarget = loanOverride || selectedGotLoan;
    if (!loanTarget) return;
    const m = getLoanAsOfMetrics(loanTarget, dateOverride || gotDate || getTodayIST());
    const n = parseFloat(rawTotalStr) || 0;
    const unpaidInt = m?.unpaidInterestRupees ?? loanTarget.accruedInterestRupees ?? 0;
    const remPrin = m?.outstandingPrincipalRupees ?? loanTarget.currentOutstandingPrincipalRupees ?? 0;
    const intApplied = Math.min(Math.max(0, n), unpaidInt);
    const prinApplied = Math.min(Math.max(0, n - intApplied), remPrin);
    setGotInterestPortion(String(Math.round(intApplied * 100) / 100));
    setGotPrincipalPortion(String(Math.round(prinApplied * 100) / 100));
  };

  const handleGaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer?.id || isGaveSubmittingRef.current || gaveSubmitting) return;
    const numPrin = parseFloat(gavePrincipal);
    if (isNaN(numPrin) || numPrin <= 0) {
      alert("Please enter a valid principal amount greater than ₹0.");
      return;
    }

    try {
      isGaveSubmittingRef.current = true;
      setGaveSubmitting(true);
      setError(null);

      const res = await fetch("/api/finance/loans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: customer.id,
          mortgageDate: gaveDate || getTodayIST(),
          principalRupees: numPrin,
          monthlyRate: parseFloat(gaveRate) || 2,
          interestMode: gaveInterestMode,
          dueDate: gaveDueDate || undefined,
          pledgedItems: [
            {
              description: gaveItemName.trim() || (gaveMetal === "gold" ? "Gold Ornament" : "Silver Ornament"),
              metalType: gaveMetal,
              purity: gavePurity.trim() || (gaveMetal === "gold" ? "22K" : "925"),
              quantity: 1,
              grossWeight: parseFloat(gaveWeight) || 0,
              netWeight: parseFloat(gaveWeight) || 0,
              identificationMark: gavePacketTag.trim() || undefined,
            },
          ],
          notes: gaveNotes.trim() || undefined,
          disburseCash: true,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to issue Girvi loan");
      }

      showToast(`Girvi Loan ${data.loan?.loanNumber || ""} of ₹${numPrin.toLocaleString("en-IN")} issued ✅`);
      setIsGaveOpen(false);
      setGavePrincipal("");
      setGaveRate("2");
      setGaveInterestMode("yearly_compound");
      setGaveItemName("");
      setGavePurity("22K");
      setGaveWeight("");
      setGavePacketTag("");
      setGaveDueDate("");
      setGaveNotes("");

      await fetchFinanceKhata();
      if (onDataChanged) onDataChanged();
      window.dispatchEvent(new CustomEvent("sj-refresh-data"));
    } catch (err: any) {
      alert(err.message || "Failed to issue loan");
    } finally {
      isGaveSubmittingRef.current = false;
      setGaveSubmitting(false);
    }
  };

  const handleGotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGotLoan || isGotSubmittingRef.current || gotSubmitting) return;

    const numTotal = parseFloat(gotAmount);
    const numInt = parseFloat(gotInterestPortion) || 0;
    const numPrin = parseFloat(gotPrincipalPortion) || 0;

    if (isNaN(numTotal) || numTotal <= 0) {
      alert("Please enter a valid payment amount.");
      return;
    }

    if (Math.abs(numInt + numPrin - numTotal) > 0.02) {
      alert(`Interest (₹${numInt}) + Principal (₹${numPrin}) must equal Total Received (₹${numTotal}).`);
      return;
    }

    const unpaidInt = selectedGotLedger?.unpaidInterestRupees ?? 0;
    if (numPrin > 0 && numInt < unpaidInt - 0.01) {
      alert(`Every penny of unpaid interest (₹${unpaidInt.toLocaleString("en-IN")}) must be recovered first before deducting principal.`);
      return;
    }

    try {
      isGotSubmittingRef.current = true;
      setGotSubmitting(true);
      setError(null);

      const res = await fetch("/api/finance/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          loanId: selectedGotLoan.id || selectedGotLoan._id,
          paymentDate: gotDate || getTodayIST(),
          totalAmountRupees: numTotal,
          interestAppliedRupees: numInt,
          principalAppliedRupees: numPrin,
          paymentMethod: gotMode,
          notes: gotNotes.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to record payment");
      }

      showToast(
        `Collected ₹${numTotal.toLocaleString("en-IN")} (व्याज ₹${numInt.toLocaleString("en-IN")} + मुद्दल ₹${numPrin.toLocaleString("en-IN")}) ✅`
      );
      setIsGotOpen(false);
      await fetchFinanceKhata();
      if (onDataChanged) onDataChanged();
      window.dispatchEvent(new CustomEvent("sj-refresh-data"));
    } catch (err: any) {
      alert(err.message || "Failed to record payment");
    } finally {
      isGotSubmittingRef.current = false;
      setGotSubmitting(false);
    }
  };

  const handleDeletePassbookEntry = async (entry: PassbookEntry) => {
    const idStr = entry.id || "";
    const canDeleteLoan = idStr.startsWith("fl_") && !idStr.startsWith("fl_int_");
    const canDeletePay = idStr.startsWith("fp_");
    if (!canDeleteLoan && !canDeletePay) return;

    const label = `${entry.title} (₹${entry.amountRupees.toLocaleString("en-IN")})`;
    if (!confirm(`Delete Gold Finance entry "${label}"? It will be saved in Deleted History so you can restore it later, and linked balances will recalculate.`)) return;

    try {
      setError(null);
      const url = canDeleteLoan
        ? `/api/finance/loans/${idStr.replace("fl_", "")}`
        : `/api/finance/payments/${idStr.replace("fp_", "")}`;
      const res = await fetch(url, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to delete entry");

      showToast(data.message || "Entry deleted ✅");
      await fetchFinanceKhata();
      if (onDataChanged) onDataChanged();
      window.dispatchEvent(new CustomEvent("sj-refresh-data"));
    } catch (err: any) {
      alert(err.message || "Failed to delete entry");
    }
  };

  if (!isOpen || !customer || !mounted) return null;

  const initials = customer.name
    ? customer.name
        .trim()
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "GF";

  const cleanPhone = (customer.phone || "").replace(/\D/g, "");

  const waReminderLink = `https://wa.me/${cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone}?text=${encodeURIComponent(
    `Namaste ${customer.name} ji! 🙏\n\nGreetings from *Siddheshwar Jewellers & Finance*.\nYour *Gold/Silver Finance Khata* summary${focusedLoanMeta ? ` (${focusedLoanMeta.loanNumber})` : ""}:\n- Remaining Principal (मुद्दल): ₹${totals.remainingPrincipal.toLocaleString("en-IN")}\n- Unpaid Interest (व्याज): ₹${totals.unpaidInterest.toLocaleString("en-IN")}\n- *Total Balance Due (एकूण बाकी): ₹${totals.totalDue.toLocaleString("en-IN")}*\n\n📍 Siddheshwar Jewellers, Visapur\n📞 +91 8329465301`
  )}`;

  const handleSms = () => {
    const text = `Namaste ${customer.name} ji! Your Gold Finance pending due at Siddheshwar Jewellers is Rs. ${totals.totalDue.toLocaleString(
      "en-IN"
    )} (Principal Rs.${totals.remainingPrincipal.toLocaleString("en-IN")} + Interest Rs.${totals.unpaidInterest.toLocaleString(
      "en-IN"
    )}).`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      showToast("Finance SMS reminder copied to clipboard!");
    }
    window.open(`sms:${cleanPhone}?body=${encodeURIComponent(text)}`, "_blank");
  };

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-md overflow-hidden p-0 sm:p-4"
    >
      {/* Main Full-Height Khatabook Passbook Container */}
      <div className="relative flex flex-col w-full h-[100dvh] sm:h-[90dvh] sm:max-w-2xl sm:rounded-2xl border border-luxury-gold/30 bg-[#0f0f12] text-white shadow-2xl overflow-hidden">
        {/* ── TOP HEADER ── */}
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#141419] px-3 sm:px-4 py-3 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl border border-luxury-gold/40 bg-luxury-gold/15 text-luxury-gold-bright hover:bg-luxury-gold hover:text-black active:scale-95 transition font-bold text-xs shrink-0"
              title="Back to Gold Finance"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>

            <div className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 font-bold text-sm sm:text-base shadow-md shrink-0">
              {initials}
            </div>

            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base text-white truncate flex items-center gap-1.5 flex-wrap">
                <span>{customer.name}</span>
                <span className="rounded bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300 inline-flex items-center gap-1">
                  <Landmark className="h-3 w-3" /> Gold Finance History
                </span>
              </h3>
              <p className="text-[11px] text-neutral-400 font-mono truncate">
                📞 {customer.phone} • {customer.address || "Visapur"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {cleanPhone && (
              <a
                href={`tel:${cleanPhone}`}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.06] text-white hover:bg-white/[0.12] hover:text-emerald-400 transition"
                title="Call customer"
              >
                <Phone className="h-4 w-4" />
              </a>
            )}
            <button
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.06] text-neutral-400 hover:text-white hover:bg-white/[0.12] transition"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scope Switcher Bar (when customer has loans and user wants single loan vs all Girvi history) */}
        {allLoans.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto px-4 py-2 border-b border-white/[0.06] bg-[#121217] text-[11px] shrink-0">
            <button
              type="button"
              onClick={() => setScopeLoanId(null)}
              className={`rounded-lg px-2.5 py-1 font-bold whitespace-nowrap transition border ${
                !scopeLoanId
                  ? "bg-luxury-gold text-black border-luxury-gold"
                  : "bg-white/5 text-neutral-300 border-white/10 hover:bg-white/10"
              }`}
            >
              All Loans ({allLoans.length})
            </button>
            {allLoans.map((l) => {
              const id = (l.id || l._id).toString();
              const isSelected = scopeLoanId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setScopeLoanId(id)}
                  className={`rounded-lg px-2.5 py-1 font-mono font-semibold whitespace-nowrap transition border ${
                    isSelected
                      ? "bg-amber-500/25 text-amber-200 border-amber-400"
                      : "bg-white/5 text-neutral-400 border-white/10 hover:text-white"
                  }`}
                >
                  {l.loanNumber} • {l.pledgedItems?.[0]?.description || "Loan"}
                </button>
              );
            })}
          </div>
        )}

        {/* Toast Notification */}
        {successMsg && (
          <div className="bg-emerald-600/90 text-white text-xs font-bold py-2 px-4 text-center flex items-center justify-center gap-2 shrink-0">
            <CheckCircle2 className="h-4 w-4" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* ── QUICK ACTION BAR (Report, Reminders, SMS — matches Udhari Khata) ── */}
        <div className="grid grid-cols-3 border-b border-white/[0.08] bg-[#17171e] text-center text-xs shrink-0">
          <button
            onClick={() => setIsReportOpen(true)}
            className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 hover:bg-white/[0.04] transition border-r border-white/[0.06]"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/[0.08] text-white">
              <FileText className="h-4 w-4 text-amber-400" />
            </div>
            <span className="text-[11px] font-semibold text-neutral-200">Report</span>
          </button>

          <a
            href={waReminderLink}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 hover:bg-white/[0.04] transition border-r border-white/[0.06]"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#25D366]/20 text-[#25D366]">
              <MessageCircle className="h-4 w-4" />
            </div>
            <span className="text-[11px] font-semibold text-[#25D366]">Reminders</span>
          </a>

          <button
            onClick={handleSms}
            className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 hover:bg-white/[0.04] transition"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/[0.08] text-cyan-400">
              <MessageSquare className="h-4 w-4" />
            </div>
            <span className="text-[11px] font-semibold text-neutral-200">SMS</span>
          </button>
        </div>

        {/* ── CURRENT BALANCE STRIP (matches Udhari Khata strip) ── */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-black/40 border-b border-white/[0.06] text-xs shrink-0">
          <div>
            <span className="text-[10px] uppercase font-bold text-neutral-400 block">
              Current Finance Balance
            </span>
            <span className={`font-mono text-base font-bold ${totals.totalDue > 0 ? "text-rose-400" : "text-emerald-400"}`}>
              {totals.totalDue > 0 ? `${maskINR(totals.totalDue)} Due` : `${maskINR(0)} (Cleared ✅)`}
            </span>
            {totals.totalDue > 0 && (
              <span className="text-[10px] font-mono text-neutral-400 block">
                मुद्दल {maskINR(totals.remainingPrincipal)} + व्याज {maskINR(totals.unpaidInterest)}
              </span>
            )}
          </div>
          <div className="text-right text-[11px] text-neutral-400 space-y-0.5">
            <div>
              <span>Principal + Interest: </span>
              <span className="font-mono text-rose-300 font-bold">{maskINR(totals.totalGave)}</span>
            </div>
            <div>
              <span>Total Paid (जमा): </span>
              <span className="font-mono text-emerald-300 font-bold">{maskINR(totals.totalGot)}</span>
            </div>
          </div>
        </div>

        {/* ── LEDGER TABLE HEADERS (Entries | You Gave | You Got) ── */}
        <div className="grid grid-cols-12 gap-2 px-4 py-2 border-b border-white/[0.08] bg-[#141419] text-[11px] font-bold uppercase tracking-wider text-neutral-400 shrink-0">
          <div className="col-span-5 text-left">Entries</div>
          <div className="col-span-3 text-right text-rose-400">You Gave</div>
          <div className="col-span-4 text-right text-emerald-400">You Got</div>
        </div>

        {/* ── LEDGER SCROLLABLE PASSBOOK LIST ── */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06] bg-[#0c0c0e]">
          {loading ? (
            <div className="py-16 text-center text-neutral-500">
              <div className="inline-block h-6 w-6 rounded-full border-2 border-luxury-gold border-t-transparent animate-spin mb-2" />
              <p className="text-xs">Loading Gold Finance history...</p>
            </div>
          ) : error ? (
            <div className="py-12 px-4 text-center text-rose-400 text-xs">{error}</div>
          ) : passbookEntries.length === 0 ? (
            <div className="py-16 text-center text-neutral-500 space-y-2">
              <p className="font-serif text-sm font-semibold text-white">No Gold Finance transactions yet</p>
              <p className="text-xs text-neutral-400 max-w-xs mx-auto">
                Use &ldquo;YOU GAVE ₹&rdquo; below to issue a new Girvi loan or &ldquo;YOU GOT ₹&rdquo; to collect interest &amp; principal.
              </p>
            </div>
          ) : (
            passbookEntries.map((entry) => {
              const d = new Date(entry.date);
              const dateFormatted = isNaN(d.getTime())
                ? entry.date
                : d.toLocaleDateString("en-IN", {
                    day: "2-digit",
                    month: "short",
                    year: "2-digit",
                  });

              return (
                <div
                  key={entry.id}
                  className="grid grid-cols-12 gap-2 items-center px-4 py-3 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="col-span-5 min-w-0 pr-1">
                    <p className="text-xs font-semibold text-neutral-200 truncate" title={entry.title}>
                      {entry.title}
                    </p>
                    <p className="text-[11px] text-neutral-400 truncate mt-0.5" title={entry.subtitle}>
                      {dateFormatted} • {entry.subtitle}
                    </p>
                    <p className="text-[10px] font-mono font-medium text-neutral-500 mt-0.5">
                      Bal. {maskINR(entry.runningBalanceRupees)}
                    </p>
                  </div>

                  <div className="col-span-3 text-right">
                    {entry.type === "gave" ? (
                      <span className="font-mono text-sm sm:text-base font-bold text-rose-400">
                        {maskINR(entry.amountRupees)}
                      </span>
                    ) : (
                      <span className="text-neutral-700 font-mono text-xs">—</span>
                    )}
                  </div>

                  <div className="col-span-4 text-right flex items-center justify-end gap-2">
                    <div>
                      {entry.type === "got" ? (
                        <span className="font-mono text-sm sm:text-base font-bold text-emerald-400">
                          {maskINR(entry.amountRupees)}
                        </span>
                      ) : (
                        <span className="text-neutral-700 font-mono text-xs">—</span>
                      )}
                    </div>
                    {((entry.id.startsWith("fl_") && !entry.id.startsWith("fl_int_")) || entry.id.startsWith("fp_")) && (
                      <button
                        type="button"
                        onClick={() => handleDeletePassbookEntry(entry)}
                        title="Delete this finance entry"
                        className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-1 text-rose-400 hover:bg-rose-600 hover:text-white transition shrink-0"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* ── FIXED BOTTOM ACTION BAR (YOU GAVE ₹ / YOU GOT ₹ — 100% Gold Finance Only) ── */}
        <div className="grid grid-cols-2 gap-3 p-3 sm:p-4 bg-[#141419] border-t border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={() => {
              setGavePrincipal("");
              setGaveRate("2");
              setGaveInterestMode("yearly_compound");
              setGaveDate(getTodayIST());
              setGaveItemName("");
              setGaveMetal("gold");
              setGavePurity("22K");
              setGaveWeight("");
              setGavePacketTag("");
              setGaveDueDate("");
              setGaveNotes("");
              setIsGaveOpen(true);
            }}
            className="flex items-center justify-center gap-2 rounded-xl bg-[#e53935] hover:bg-[#d32f2f] active:scale-[0.98] py-3 px-4 text-white font-bold text-xs sm:text-sm tracking-wider uppercase shadow-lg shadow-rose-950/40 transition"
          >
            <Minus className="h-4 w-4 stroke-[3]" />
            <span>YOU GAVE ₹ (लोन)</span>
          </button>

          <button
            type="button"
            disabled={activeLoans.length === 0}
            onClick={() => openGotSubModal()}
            className="flex items-center justify-center gap-2 rounded-xl bg-[#00a86b] hover:bg-[#00915c] active:scale-[0.98] py-3 px-4 text-white font-bold text-xs sm:text-sm tracking-wider uppercase shadow-lg shadow-emerald-950/40 transition disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus className="h-4 w-4 stroke-[3]" />
            <span>YOU GOT ₹ (जमा)</span>
          </button>
        </div>
      </div>

      {/* ========================================================
          SUB-MODAL 1: YOU GAVE ₹ (ISSUE NEW GIRVI LOAN)
          ======================================================== */}
      {isGaveOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 bg-black/80 backdrop-blur-md">
          <div className="relative w-full max-w-md rounded-2xl border border-rose-500/40 bg-[#16161c] text-white shadow-2xl p-5 space-y-3.5 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div>
                <h4 className="font-bold text-sm text-white">Issue New Girvi Loan (नवीन गहाण कर्ज)</h4>
                <p className="text-[11px] text-neutral-400">Client: {customer.name}</p>
              </div>
              <button onClick={() => setIsGaveOpen(false)} className="text-neutral-400 hover:text-white p-1">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleGaveSubmit} className="space-y-3">
              <div>
                <label className="block text-[10px] font-bold text-rose-300 uppercase mb-1">
                  Principal Amount (मुद्दल ₹) *
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  placeholder="e.g. 15000"
                  value={gavePrincipal}
                  onChange={(e) => setGavePrincipal(e.target.value)}
                  className="w-full rounded-xl border border-rose-500/40 bg-black/60 px-3 py-2 text-sm font-mono font-bold text-rose-300 focus:border-rose-400 focus:outline-none"
                  autoFocus
                />
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-black/30 p-3">
                <InterestControls
                  compact
                  rate={gaveRate}
                  onRateChange={setGaveRate}
                  interestMode={gaveInterestMode}
                  onInterestModeChange={setGaveInterestMode}
                />
              </div>

              {parseFloat(gavePrincipal) > 0 && parseFloat(gaveRate) > 0 && (() => {
                const pNum = parseFloat(gavePrincipal);
                const rNum = parseFloat(gaveRate);
                const todayStr = getTodayIST();
                let preview: ReturnType<typeof calculateMortgageInterest> | null = null;
                try {
                  if (gaveDate && gaveDate <= todayStr) {
                    preview = calculateMortgageInterest({
                      mortgageDate: gaveDate,
                      principalRupees: pNum,
                      asOfDate: todayStr,
                      monthlyRate: rNum,
                      interestMode: gaveInterestMode,
                    });
                  }
                } catch {
                  preview = null;
                }
                return (
                  <div className="rounded-xl border border-luxury-gold/30 bg-luxury-gold/5 px-3 py-2 text-[11px] font-mono space-y-1">
                    <div className="flex justify-between text-amber-200">
                      <span>Monthly Interest (@ {rNum}%):</span>
                      <strong>{formatINR((pNum * rNum) / 100)} / mo</strong>
                    </div>
                    {preview && preview.chargeableMonths > 0 && (
                      <div className="flex justify-between text-rose-300 border-t border-white/10 pt-1">
                        <span>Backdated ({preview.chargeableMonths} mo):</span>
                        <strong>Due {formatINR(preview.totalDueRupees)}</strong>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-[10px] font-bold text-neutral-300 uppercase mb-1">
                    Pledged Item (वस्तू) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Gold Chain"
                    value={gaveItemName}
                    onChange={(e) => setGaveItemName(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-1.5 text-xs text-white focus:border-rose-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-neutral-300 uppercase mb-1">Metal</label>
                  <select
                    value={gaveMetal}
                    onChange={(e) => {
                      const nextM = e.target.value as "gold" | "silver";
                      setGaveMetal(nextM);
                      setGavePurity(nextM === "gold" ? "22K" : "925");
                    }}
                    className="w-full rounded-xl border border-white/10 bg-black/60 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="gold">Gold</option>
                    <option value="silver">Silver</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-neutral-300 uppercase mb-1">Purity</label>
                  <input
                    type="text"
                    placeholder={gaveMetal === "gold" ? "22K" : "925"}
                    value={gavePurity}
                    onChange={(e) => setGavePurity(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/60 px-2.5 py-1.5 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-cyan-300 uppercase mb-1">Packet / Locker Tag</label>
                  <input
                    type="text"
                    placeholder="e.g. Box-A / Pkt-12"
                    value={gavePacketTag}
                    onChange={(e) => setGavePacketTag(e.target.value)}
                    className="w-full rounded-xl border border-cyan-500/30 bg-black/60 px-2.5 py-1.5 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-neutral-300 uppercase mb-1">Weight (g) *</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    placeholder="5.000"
                    value={gaveWeight}
                    onChange={(e) => setGaveWeight(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/60 px-2.5 py-1.5 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-neutral-400 uppercase mb-1">Loan Date</label>
                  <input
                    type="date"
                    value={gaveDate}
                    onChange={(e) => setGaveDate(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/60 px-2 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-amber-300 uppercase mb-1">Promise Date</label>
                  <input
                    type="date"
                    value={gaveDueDate}
                    onChange={(e) => setGaveDueDate(e.target.value)}
                    className="w-full rounded-xl border border-amber-500/30 bg-black/60 px-2 py-1.5 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-neutral-400 uppercase mb-1">Notes</label>
                <input
                  type="text"
                  placeholder="Optional packet / locker notes"
                  value={gaveNotes}
                  onChange={(e) => setGaveNotes(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-1.5 text-xs text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setIsGaveOpen(false)}
                  className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-neutral-300 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={gaveSubmitting}
                  className="rounded-xl bg-gradient-to-r from-rose-600 to-red-600 px-5 py-2 text-xs font-bold text-white shadow-md hover:brightness-110 disabled:opacity-50"
                >
                  {gaveSubmitting ? "Saving..." : "Issue Girvi Loan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          SUB-MODAL 2: YOU GOT ₹ (STRICT INTEREST-FIRST LOAN PAYMENT)
          ======================================================== */}
      {isGotOpen && selectedGotLoan && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 bg-black/80 backdrop-blur-md">
          <div className="relative w-full max-w-md rounded-2xl border border-emerald-500/40 bg-[#16161c] text-white shadow-2xl p-5 space-y-3.5 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div>
                <h4 className="font-bold text-sm text-white">Collect Loan Payment (जमा करा)</h4>
                <p className="text-[11px] text-neutral-400">From: {customer.name} • Interest recovered first</p>
              </div>
              <button onClick={() => setIsGotOpen(false)} className="text-neutral-400 hover:text-white p-1">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleGotSubmit} className="space-y-3.5">
              {/* Loan Selector when multiple active loans */}
              <div>
                <label className="block text-[10px] font-bold uppercase text-neutral-300 mb-1">
                  Target Active Girvi Loan *
                </label>
                <select
                  value={selectedGotLoan.id || selectedGotLoan._id}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setGotLoanId(nextId);
                    const nextLoan = activeLoans.find((l) => (l.id || l._id) === nextId);
                    if (nextLoan) {
                      const m = getLoanAsOfMetrics(nextLoan, gotDate || getTodayIST());
                      const uInt = m?.unpaidInterestRupees ?? nextLoan.accruedInterestRupees ?? 0;
                      const rPrin = m?.outstandingPrincipalRupees ?? nextLoan.currentOutstandingPrincipalRupees ?? 0;
                      const initAmt = uInt > 0 ? uInt : Math.min(1000, rPrin);
                      applyGotTotal(String(Math.round(initAmt * 100) / 100), nextLoan, gotDate);
                    }
                  }}
                  className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-xs font-mono font-bold text-amber-200 focus:border-emerald-400 focus:outline-none"
                >
                  {activeLoans.map((l) => (
                    <option key={l.id || l._id} value={l.id || l._id}>
                      {l.loanNumber} — {l.pledgedItems?.[0]?.description || "Ornament"} (Due ₹
                      {Math.round(l.totalDueRupees || 0).toLocaleString("en-IN")})
                    </option>
                  ))}
                </select>
              </div>

              {/* Live Loan Due Snapshot as of gotDate */}
              <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl border border-white/10 bg-black/40 text-center font-mono">
                <div>
                  <span className="text-[10px] text-neutral-400 uppercase block font-bold">शिल्लक मुद्दल</span>
                  <span className="text-xs font-bold text-amber-300">
                    ₹{Math.round(selectedGotLedger?.outstandingPrincipalRupees ?? 0).toLocaleString("en-IN")}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-400 uppercase block font-bold">शिल्लक व्याज</span>
                  <span className="text-xs font-bold text-rose-300">
                    ₹{Math.round(selectedGotLedger?.unpaidInterestRupees ?? 0).toLocaleString("en-IN")}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-400 uppercase block font-bold">एकूण बाकी</span>
                  <span className="text-xs font-bold text-emerald-400">
                    ₹{Math.round(selectedGotLedger?.totalDueRupees ?? 0).toLocaleString("en-IN")}
                  </span>
                </div>
              </div>

              {/* Total Received */}
              <div>
                <label className="block text-xs font-bold text-emerald-300 uppercase mb-1">
                  Amount Received (₹) *
                </label>
                <input
                  type="number"
                  step="any"
                  min="1"
                  required
                  value={gotAmount}
                  onChange={(e) => applyGotTotal(e.target.value)}
                  className="w-full rounded-xl border border-emerald-500/40 bg-black/60 px-4 py-2.5 text-base font-mono font-bold text-emerald-300 focus:border-emerald-400 focus:outline-none"
                  autoFocus
                />
                {selectedGotLedger && selectedGotLedger.totalDueRupees > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <span className="text-[10px] text-neutral-400 uppercase font-bold">Quick:</span>
                    {selectedGotLedger.unpaidInterestRupees > 0 && (
                      <button
                        type="button"
                        onClick={() => applyGotTotal(String(selectedGotLedger.unpaidInterestRupees))}
                        className="rounded-lg bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300 border border-rose-500/30"
                      >
                        Interest Only (₹{selectedGotLedger.unpaidInterestRupees.toLocaleString("en-IN")})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => applyGotTotal(String(Math.round(selectedGotLedger.totalDueRupees * 0.5)))}
                      className="rounded-lg bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-neutral-300 border border-white/10"
                    >
                      50% Due
                    </button>
                    <button
                      type="button"
                      onClick={() => applyGotTotal(String(selectedGotLedger.totalDueRupees))}
                      className="rounded-lg bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 border border-emerald-500/30"
                    >
                      Full Close (₹{selectedGotLedger.totalDueRupees.toLocaleString("en-IN")})
                    </button>
                  </div>
                )}
              </div>

              {/* Waterfall Split Display */}
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/40 px-3 py-2 text-[11px] text-emerald-300 flex items-center justify-between font-mono">
                <span>व्याज प्रथम: ₹{gotInterestPortion || 0}</span>
                <span className="text-neutral-500">→</span>
                <span>उरलेली मुद्दल: ₹{gotPrincipalPortion || 0}</span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-rose-300 mb-1">Interest Paid (₹)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={gotInterestPortion}
                    onChange={(e) => {
                      const rawInt = e.target.value;
                      const maxInt = selectedGotLedger?.unpaidInterestRupees ?? 0;
                      const parsedInt = Math.max(0, Math.min(parseFloat(rawInt) || 0, maxInt));
                      setGotInterestPortion(rawInt);
                      const curPrin = parsedInt < maxInt ? 0 : (parseFloat(gotPrincipalPortion) || 0);
                      if (parsedInt < maxInt) setGotPrincipalPortion("0");
                      setGotAmount(String(Math.round((parsedInt + curPrin) * 100) / 100));
                    }}
                    className="w-full rounded-xl border border-rose-500/30 bg-black/60 px-3 py-1.5 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-amber-300 mb-1">Principal Paid (₹)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={gotPrincipalPortion}
                    onChange={(e) => {
                      const rawPrin = e.target.value;
                      const maxInt = selectedGotLedger?.unpaidInterestRupees ?? 0;
                      const maxPrin = selectedGotLedger?.outstandingPrincipalRupees ?? 0;
                      const parsedPrin = Math.max(0, Math.min(parseFloat(rawPrin) || 0, maxPrin));
                      setGotPrincipalPortion(rawPrin);
                      const reqInt = parsedPrin > 0 ? maxInt : (parseFloat(gotInterestPortion) || 0);
                      setGotInterestPortion(String(Math.round(reqInt * 100) / 100));
                      setGotAmount(String(Math.round((reqInt + parsedPrin) * 100) / 100));
                    }}
                    className="w-full rounded-xl border border-amber-500/30 bg-black/60 px-3 py-1.5 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setGotMode("cash")}
                  className={`rounded-xl p-2 text-xs font-bold border ${
                    gotMode === "cash"
                      ? "bg-emerald-600 text-white border-emerald-400"
                      : "bg-black/50 text-neutral-400 border-white/10"
                  }`}
                >
                  💵 Cash (Rojmel)
                </button>
                <button
                  type="button"
                  onClick={() => setGotMode("online")}
                  className={`rounded-xl p-2 text-xs font-bold border ${
                    gotMode === "online"
                      ? "bg-cyan-600 text-white border-cyan-400"
                      : "bg-black/50 text-neutral-400 border-white/10"
                  }`}
                >
                  📲 Online (UPI)
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-neutral-400 uppercase mb-1">Payment Date</label>
                  <input
                    type="date"
                    value={gotDate}
                    onChange={(e) => {
                      const d = e.target.value;
                      setGotDate(d);
                      if (d && gotAmount) applyGotTotal(gotAmount, selectedGotLoan, d);
                    }}
                    className="w-full rounded-xl border border-white/10 bg-black/60 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-neutral-400 uppercase mb-1">Notes</label>
                  <input
                    type="text"
                    placeholder="Optional notes"
                    value={gotNotes}
                    onChange={(e) => setGotNotes(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/60 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setIsGotOpen(false)}
                  className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={gotSubmitting}
                  className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2 text-xs font-bold text-white shadow-md hover:brightness-110 disabled:opacity-50"
                >
                  {gotSubmitting ? "Saving..." : "Save Payment (जमा करा)"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          SUB-MODAL 3: PRINTABLE GOLD FINANCE ACCOUNT STATEMENT (REPORT)
          ======================================================== */}
      {isReportOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 bg-black/85 backdrop-blur-md">
          <div className="relative w-full max-w-xl max-h-[92dvh] flex flex-col rounded-2xl border border-white/10 bg-white text-black shadow-2xl p-6 overflow-hidden">
            <div className="flex items-center justify-between border-b pb-3 mb-4">
              <div>
                <h3 className="font-serif font-bold text-base text-neutral-900">
                  SIDDHESHWAR JEWELLERS &amp; FINANCE
                </h3>
                <p className="text-xs text-neutral-600">
                  Gold Finance Account Statement (गहाण खातेवही){focusedLoanMeta ? ` • ${focusedLoanMeta.loanNumber}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-1.5 rounded-lg bg-neutral-900 text-white px-3 py-1.5 text-xs font-bold hover:bg-neutral-800 transition"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print / PDF</span>
                </button>
                <button onClick={() => setIsReportOpen(false)} className="text-neutral-500 hover:text-black p-1">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-neutral-100 p-3 mb-3 text-xs flex justify-between">
              <div>
                <p className="font-bold text-neutral-900">{customer.name}</p>
                <p className="text-neutral-600 font-mono">📞 {customer.phone}</p>
                <p className="text-neutral-600">📍 {customer.address || "Visapur"}</p>
              </div>
              <div className="text-right">
                <p className="text-neutral-500 text-[11px]">Pending Finance Balance Due</p>
                <p className="font-mono text-lg font-bold text-rose-600">{maskINR(totals.totalDue)}</p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto border rounded-lg text-xs">
              <table className="w-full text-left">
                <thead className="bg-neutral-100 border-b font-bold text-neutral-700">
                  <tr>
                    <th className="p-2">Date</th>
                    <th className="p-2">Description</th>
                    <th className="p-2 text-right text-rose-600">You Gave</th>
                    <th className="p-2 text-right text-emerald-600">You Got</th>
                    <th className="p-2 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-[11px]">
                  {passbookEntries.map((e) => (
                    <tr key={e.id}>
                      <td className="p-2 font-mono whitespace-nowrap">
                        {new Date(e.date).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "2-digit",
                        })}
                      </td>
                      <td className="p-2 truncate max-w-[160px]">{e.title}</td>
                      <td className="p-2 text-right font-mono font-bold text-rose-600">
                        {e.type === "gave" ? maskINR(e.amountRupees) : "—"}
                      </td>
                      <td className="p-2 text-right font-mono font-bold text-emerald-600">
                        {e.type === "got" ? maskINR(e.amountRupees) : "—"}
                      </td>
                      <td className="p-2 text-right font-mono font-bold text-neutral-900">
                        {maskINR(e.runningBalanceRupees)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-between items-center pt-3 border-t mt-3 text-xs font-bold text-neutral-800">
              <div>
                <span>Total Given: {maskINR(totals.totalGave)}</span>
                <span className="mx-2">•</span>
                <span>Total Received: {maskINR(totals.totalGot)}</span>
              </div>
              <div className="font-mono text-sm text-rose-600">Net Due: {maskINR(totals.totalDue)}</div>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
