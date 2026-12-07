"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, UserPlus, CreditCard, Check, AlertCircle } from "lucide-react";

interface QuickActionModalProps {
  isOpen: boolean;
  initialTab?: "finance_client" | "finance_payment";
  onClose: () => void;
  onSuccess: () => void;
}

export default function QuickActionModal({
  isOpen,
  initialTab = "finance_client",
  onClose,
  onSuccess,
}: QuickActionModalProps) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const isSubmittingRef = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [loans, setLoans] = useState<any[]>([]);

  const [clientForm, setClientForm] = useState({
    fullName: "",
    mobileNumber: "",
    secondaryPhone: "",
    address: "",
    identificationType: "aadhar",
    identificationNumber: "",
    notes: "",
  });

  const [paymentForm, setPaymentForm] = useState({
    loanId: "",
    paymentDate: new Date().toISOString().split("T")[0],
    totalAmountRupees: "",
    principalAppliedRupees: "",
    interestAppliedRupees: "",
    paymentMethod: "cash",
    referenceTransactionId: "",
    notes: "",
  });

  useEffect(() => {
    setActiveTab(initialTab);
    setError(null);
    setSuccessMsg(null);
  }, [initialTab, isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    fetch("/api/finance/loans?status=active")
      .then((r) => r.json())
      .then((d) => d.success && setLoans(d.loans));
  }, [isOpen]);

  if (!isOpen) return null;

  const handleClientSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || loading) return;
    isSubmittingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/finance/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(clientForm),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to create customer");

      setSuccessMsg(`Customer "${data.customer.fullName}" (${data.customer.customerId}) registered!`);
      setClientForm({
        fullName: "",
        mobileNumber: "",
        secondaryPhone: "",
        address: "",
        identificationType: "aadhar",
        identificationNumber: "",
        notes: "",
      });
      onSuccess();
      setTimeout(() => onClose(), 1200);
    } catch (err: any) {
      setError(err.message);
    } finally {
      isSubmittingRef.current = false;
      setLoading(false);
    }
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || loading) return;
    isSubmittingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/finance/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(paymentForm),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to record payment");

      setSuccessMsg(`Payment of ₹${paymentForm.totalAmountRupees} recorded!`);
      onSuccess();
      setTimeout(() => onClose(), 1200);
    } catch (err: any) {
      setError(err.message);
    } finally {
      isSubmittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-md overflow-y-auto modal-backdrop">
      <div className="relative w-full max-w-2xl rounded-2xl border border-white/[0.12] bg-luxury-graphite text-white shadow-2xl overflow-hidden my-auto max-h-[92dvh] flex flex-col modal-content">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-white/[0.02] px-4 sm:px-6 py-3.5 sm:py-4 shrink-0">
          <div>
            <h3 className="font-serif text-[15px] font-bold tracking-wide text-white">Gold Finance Quick Action</h3>
            <p className="text-[11px] text-luxury-muted">Fast transactional entry — register a client or collect payment</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-luxury-muted hover:bg-white/[0.08] hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab Selection */}
        <div className="flex border-b border-white/[0.08] bg-luxury-obsidian/60 px-3 sm:px-4 py-2 gap-1 overflow-x-auto scrollbar-thin shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("finance_client")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all duration-200 shrink-0 ${
              activeTab === "finance_client"
                ? "bg-luxury-gold text-black shadow-gold-glow font-bold border border-luxury-gold-bright"
                : "text-luxury-muted hover:bg-white/[0.06] hover:text-white"
            }`}
          >
            <UserPlus className="h-4 w-4" />
            <span>Add Client</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("finance_payment")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all duration-200 shrink-0 ${
              activeTab === "finance_payment"
                ? "bg-luxury-gold text-black shadow-gold-glow font-bold border border-luxury-gold-bright"
                : "text-luxury-muted hover:bg-white/[0.06] hover:text-white"
            }`}
          >
            <CreditCard className="h-4 w-4 text-luxury-gold" />
            <span>Record Payment</span>
          </button>
        </div>

        {/* Scrollable Modal Content Container */}
        <div className="overflow-y-auto flex-1 overscroll-y-contain">
          {/* Status Alerts */}
          {(error || successMsg) && (
            <div className="px-4 sm:px-6 pt-4">
              {error && (
                <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-xs text-red-700 border border-red-200">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              {successMsg && (
                <div className="flex items-center gap-2 rounded-xl bg-luxury-gold-subtle p-3 text-xs text-luxury-gold-dark border border-luxury-gold/30 font-medium">
                  <Check className="h-4 w-4 shrink-0 text-luxury-gold-dark" />
                  <span>{successMsg}</span>
                </div>
              )}
            </div>
          )}

          {/* Tab 1: Finance Client Form */}
          {activeTab === "finance_client" && (
            <form onSubmit={handleClientSubmit} className="p-4 sm:p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-luxury-charcoal mb-1">Customer Full Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ramesh Patil"
                    value={clientForm.fullName}
                    onChange={(e) => setClientForm({ ...clientForm, fullName: e.target.value })}
                    className="w-full rounded-xl border border-luxury-beige px-3 py-2 text-xs focus:border-luxury-gold focus:ring-1 focus:ring-luxury-gold focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-luxury-charcoal mb-1">Mobile Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="10-digit mobile"
                    value={clientForm.mobileNumber}
                    onChange={(e) => setClientForm({ ...clientForm, mobileNumber: e.target.value })}
                    className="w-full rounded-xl border border-luxury-beige px-3 py-2 text-xs focus:border-luxury-gold focus:ring-1 focus:ring-luxury-gold focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-luxury-charcoal mb-1">ID Proof Type</label>
                  <select
                    value={clientForm.identificationType}
                    onChange={(e) => setClientForm({ ...clientForm, identificationType: e.target.value as any })}
                    className="w-full rounded-xl border border-luxury-beige px-3 py-2 text-xs focus:border-luxury-gold focus:ring-1 focus:ring-luxury-gold focus:outline-none"
                  >
                    <option value="aadhar">Aadhaar Card</option>
                    <option value="pan">PAN Card</option>
                    <option value="voter_id">Voter ID</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-luxury-charcoal mb-1">ID Number (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. XXXX-XXXX-1234"
                    value={clientForm.identificationNumber}
                    onChange={(e) => setClientForm({ ...clientForm, identificationNumber: e.target.value })}
                    className="w-full rounded-xl border border-luxury-beige px-3 py-2 text-xs focus:border-luxury-gold focus:ring-1 focus:ring-luxury-gold focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-luxury-charcoal mb-1">Address</label>
                <textarea
                  rows={2}
                  placeholder="Residential address"
                  value={clientForm.address}
                  onChange={(e) => setClientForm({ ...clientForm, address: e.target.value })}
                  className="w-full rounded-xl border border-luxury-beige px-3 py-2 text-xs focus:border-luxury-gold focus:ring-1 focus:ring-luxury-gold focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-luxury-beige px-4 py-2 text-xs font-semibold text-luxury-charcoal hover:bg-luxury-ivory"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-xl bg-gradient-to-r from-luxury-gold-dark via-luxury-gold to-luxury-gold-dark px-5 py-2 text-xs font-semibold text-white shadow-luxury hover:brightness-105 active:scale-95 transition disabled:opacity-50"
                >
                  {loading ? "Creating..." : "Register Client"}
                </button>
              </div>
            </form>
          )}

          {/* Tab 2: Record Finance Payment */}
          {activeTab === "finance_payment" && (
            <form onSubmit={handlePaymentSubmit} className="p-4 sm:p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-luxury-charcoal mb-1">Select Active Loan *</label>
                <select
                  required
                  value={paymentForm.loanId}
                  onChange={(e) => {
                    const lId = e.target.value;
                    const selectedLoan = loans.find((l) => (l.id || l._id) === lId);
                    setPaymentForm({
                      ...paymentForm,
                      loanId: lId,
                      totalAmountRupees: selectedLoan ? String(selectedLoan.accruedInterestRupees || "") : "",
                      interestAppliedRupees: selectedLoan ? String(selectedLoan.accruedInterestRupees || "") : "",
                      principalAppliedRupees: "0",
                    });
                  }}
                  className="w-full rounded-xl border border-luxury-beige px-3 py-2 text-xs focus:border-luxury-gold focus:ring-1 focus:ring-luxury-gold focus:outline-none"
                >
                  <option value="">Select an active loan...</option>
                  {loans.map((l) => (
                    <option key={l.id || l._id} value={l.id || l._id}>
                      {l.loanNumber} — {l.customerId?.fullName || "Client"} (Principal: ₹{l.currentOutstandingPrincipalRupees?.toLocaleString("en-IN")})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-luxury-charcoal mb-1">Total Received (₹) *</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={paymentForm.totalAmountRupees}
                    onChange={(e) => {
                      const val = e.target.value;
                      const n = parseFloat(val) || 0;
                      const selectedLoan = loans.find((l) => (l.id || l._id) === paymentForm.loanId);
                      const unpaidInt = selectedLoan ? (selectedLoan.accruedInterestRupees || 0) : 0;
                      const remPrin = selectedLoan ? (selectedLoan.currentOutstandingPrincipalRupees ?? selectedLoan.originalPrincipalRupees ?? 0) : n;
                      const intApplied = Math.min(Math.max(0, n), unpaidInt);
                      const prinApplied = Math.min(Math.max(0, n - intApplied), remPrin);
                      setPaymentForm({
                        ...paymentForm,
                        totalAmountRupees: val,
                        interestAppliedRupees: String(Math.round(intApplied * 100) / 100),
                        principalAppliedRupees: String(Math.round(prinApplied * 100) / 100),
                      });
                    }}
                    className="w-full rounded-xl border border-luxury-beige px-3 py-2 text-xs focus:border-luxury-gold focus:ring-1 focus:ring-luxury-gold focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-luxury-charcoal mb-1">Interest Applied (₹)</label>
                  <input
                    type="number"
                    step="any"
                    value={paymentForm.interestAppliedRupees}
                    onChange={(e) => {
                      const val = e.target.value;
                      const selectedLoan = loans.find((l) => (l.id || l._id) === paymentForm.loanId);
                      const unpaidInt = selectedLoan ? (selectedLoan.accruedInterestRupees || 0) : 0;
                      const parsedInt = Math.max(0, Math.min(parseFloat(val) || 0, unpaidInt));
                      const curPrin = parsedInt < unpaidInt ? 0 : (parseFloat(paymentForm.principalAppliedRupees) || 0);
                      setPaymentForm({
                        ...paymentForm,
                        interestAppliedRupees: val,
                        principalAppliedRupees: String(curPrin),
                        totalAmountRupees: String(Math.round((parsedInt + curPrin) * 100) / 100),
                      });
                    }}
                    className="w-full rounded-xl border border-luxury-beige px-3 py-2 text-xs focus:border-luxury-gold focus:ring-1 focus:ring-luxury-gold focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-luxury-charcoal mb-1">Principal Applied (₹)</label>
                  <input
                    type="number"
                    step="any"
                    value={paymentForm.principalAppliedRupees}
                    onChange={(e) => {
                      const val = e.target.value;
                      const selectedLoan = loans.find((l) => (l.id || l._id) === paymentForm.loanId);
                      const unpaidInt = selectedLoan ? (selectedLoan.accruedInterestRupees || 0) : 0;
                      const remPrin = selectedLoan ? (selectedLoan.currentOutstandingPrincipalRupees ?? selectedLoan.originalPrincipalRupees ?? 0) : 0;
                      const parsedPrin = Math.max(0, Math.min(parseFloat(val) || 0, remPrin));
                      const reqInt = parsedPrin > 0 ? unpaidInt : (parseFloat(paymentForm.interestAppliedRupees) || 0);
                      setPaymentForm({
                        ...paymentForm,
                        principalAppliedRupees: val,
                        interestAppliedRupees: String(Math.round(reqInt * 100) / 100),
                        totalAmountRupees: String(Math.round((reqInt + parsedPrin) * 100) / 100),
                      });
                    }}
                    className="w-full rounded-xl border border-luxury-beige px-3 py-2 text-xs focus:border-luxury-gold focus:ring-1 focus:ring-luxury-gold focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-luxury-charcoal mb-1">Payment Method</label>
                  <select
                    value={paymentForm.paymentMethod}
                    onChange={(e) => setPaymentForm({ ...paymentForm, paymentMethod: e.target.value as any })}
                    className="w-full rounded-xl border border-luxury-beige px-3 py-2 text-xs focus:border-luxury-gold focus:ring-1 focus:ring-luxury-gold focus:outline-none"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cheque">Cheque</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-luxury-charcoal mb-1">Payment Date</label>
                  <input
                    type="date"
                    value={paymentForm.paymentDate}
                    onChange={(e) => setPaymentForm({ ...paymentForm, paymentDate: e.target.value })}
                    className="w-full rounded-xl border border-luxury-beige px-3 py-2 text-xs focus:border-luxury-gold focus:ring-1 focus:ring-luxury-gold focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-luxury-beige px-4 py-2 text-xs font-semibold text-luxury-charcoal hover:bg-luxury-ivory"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-xl bg-gradient-to-r from-luxury-gold-dark via-luxury-gold to-luxury-gold-dark px-5 py-2 text-xs font-semibold text-white shadow-luxury hover:brightness-105 active:scale-95 transition disabled:opacity-50"
                >
                  {loading ? "Recording..." : "Record Payment & Print Receipt"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
