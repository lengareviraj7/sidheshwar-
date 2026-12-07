"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";

interface PrivacyContextType {
  hideNumbers: boolean;
  isUpdating: boolean;
  toggleHideNumbers: () => Promise<void>;
  setHideNumbers: (val: boolean) => Promise<void>;
  maskINR: (amount: number | string | null | undefined, options?: { prefix?: string; decimals?: number }) => string;
  maskWeight: (weight: number | string | null | undefined, decimals?: number, unit?: string) => string;
  maskCount: (count: number | string | null | undefined, suffix?: string) => string;
  maskPercent: (pct: number | string | null | undefined, decimals?: number) => string;
}

const STORAGE_KEY = "sj_hide_numbers";

const PrivacyContext = createContext<PrivacyContextType>({
  hideNumbers: false,
  isUpdating: false,
  toggleHideNumbers: async () => {},
  setHideNumbers: async () => {},
  maskINR: (amt) => `₹${Math.round(Number(amt) || 0).toLocaleString("en-IN")}`,
  maskWeight: (wt, decimals = 3, unit = "g") => `${(Number(wt) || 0).toFixed(decimals)}${unit}`,
  maskCount: (c, suffix = "") => `${c ?? 0}${suffix}`,
  maskPercent: (p, decimals = 1) => `${(Number(p) || 0).toFixed(decimals)}%`,
});

export function PrivacyProvider({ children }: { children: React.ReactNode }) {
  const [hideNumbers, setHideNumbersState] = useState<boolean>(false);
  const [isUpdating, setIsUpdating] = useState<boolean>(false);

  const applyPrivacyState = useCallback((val: boolean) => {
    setHideNumbersState(val);
    try {
      localStorage.setItem(STORAGE_KEY, val ? "1" : "0");
    } catch (_) {}
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("privacy-mode", val);
    }
  }, []);

  // Sync from localStorage first (instant), then canonical DB setting
  useEffect(() => {
    try {
      const cached = localStorage.getItem(STORAGE_KEY);
      if (cached === "1") {
        applyPrivacyState(true);
      }
    } catch (_) {}

    let cancelled = false;
    const syncFromServer = async () => {
      try {
        const res = await fetch("/api/settings", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data.success && data.settings && typeof data.settings.hideNumbersMode === "boolean") {
          applyPrivacyState(data.settings.hideNumbersMode);
        }
      } catch (_) {}
    };

    syncFromServer();
    const onRefresh = () => syncFromServer();
    window.addEventListener("sj-refresh-data", onRefresh);
    return () => {
      cancelled = true;
      window.removeEventListener("sj-refresh-data", onRefresh);
    };
  }, [applyPrivacyState]);

  const setHideNumbers = useCallback(
    async (val: boolean) => {
      const previous = hideNumbers;
      applyPrivacyState(val);
      setIsUpdating(true);
      try {
        const res = await fetch("/api/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "set_privacy_mode",
            hideNumbersMode: val,
          }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          applyPrivacyState(Boolean(data.hideNumbersMode));
          window.dispatchEvent(new CustomEvent("sj-privacy-changed", { detail: { hideNumbers: Boolean(data.hideNumbersMode) } }));
          window.dispatchEvent(new Event("sj-refresh-data"));
        } else {
          applyPrivacyState(previous);
        }
      } catch (_) {
        applyPrivacyState(previous);
      } finally {
        setIsUpdating(false);
      }
    },
    [hideNumbers, applyPrivacyState]
  );

  const toggleHideNumbers = useCallback(async () => {
    await setHideNumbers(!hideNumbers);
  }, [hideNumbers, setHideNumbers]);

  const maskINR = useCallback(
    (amount: number | string | null | undefined, options?: { prefix?: string; decimals?: number }) => {
      const prefix = options?.prefix ?? "₹";
      if (hideNumbers) return `${prefix}****`;
      const num = Number(amount) || 0;
      if (options?.decimals !== undefined) {
        return `${prefix}${num.toLocaleString("en-IN", {
          minimumFractionDigits: options.decimals,
          maximumFractionDigits: options.decimals,
        })}`;
      }
      const roundedPaise = Math.round(num * 100);
      const hasFractional = roundedPaise % 100 !== 0;
      return `${prefix}${(roundedPaise / 100).toLocaleString("en-IN", {
        minimumFractionDigits: hasFractional ? 2 : 0,
        maximumFractionDigits: 2,
      })}`;
    },
    [hideNumbers]
  );

  const maskWeight = useCallback(
    (weight: number | string | null | undefined, decimals = 3, unit = "g") => {
      if (hideNumbers) return unit ? `**** ${unit}` : "****";
      const num = Number(weight) || 0;
      return `${num.toFixed(decimals)}${unit}`;
    },
    [hideNumbers]
  );

  const maskCount = useCallback(
    (count: number | string | null | undefined, suffix = "") => {
      if (hideNumbers) return `****${suffix ? ` ${suffix.trim()}` : ""}`;
      return `${count ?? 0}${suffix}`;
    },
    [hideNumbers]
  );

  const maskPercent = useCallback(
    (pct: number | string | null | undefined, decimals = 1) => {
      if (hideNumbers) return "****%";
      const num = Number(pct) || 0;
      return `${num.toFixed(decimals)}%`;
    },
    [hideNumbers]
  );

  return (
    <PrivacyContext.Provider
      value={{
        hideNumbers,
        isUpdating,
        toggleHideNumbers,
        setHideNumbers,
        maskINR,
        maskWeight,
        maskCount,
        maskPercent,
      }}
    >
      {children}
    </PrivacyContext.Provider>
  );
}

export function usePrivacy() {
  return useContext(PrivacyContext);
}
