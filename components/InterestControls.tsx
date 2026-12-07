"use client";

import React from "react";
import { Percent } from "lucide-react";

export const PRESET_RATES = [
  { value: 2, label: "2% (Default)" },
  { value: 2.5, label: "2.5%" },
  { value: 3, label: "3%" },
  { value: 1.5, label: "1.5%" },
  { value: 1.75, label: "1.75%" },
];

interface InterestControlsProps {
  rate: string;
  onRateChange: (val: string) => void;
  interestMode: "yearly_compound" | "simple";
  onInterestModeChange: (mode: "yearly_compound" | "simple") => void;
  compact?: boolean;
}

/**
 * Shared Monthly Rate (presets + custom) and Interest Calculation Method
 * selector matching siddheshwar-jewelers-mortgage.vercel.app.
 */
export default function InterestControls({
  rate,
  onRateChange,
  interestMode,
  onInterestModeChange,
  compact = false,
}: InterestControlsProps) {
  const numericRate = parseFloat(rate);

  return (
    <div className={compact ? "space-y-2.5" : "space-y-3.5"}>
      {/* Monthly Interest Rate */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="block text-[10px] sm:text-xs font-bold uppercase text-neutral-300">
            Monthly Interest Rate (%) *
          </label>
          <span className="text-[10px] font-semibold text-luxury-gold">Default: 2% / month</span>
        </div>

        <div className="grid grid-cols-5 gap-1.5 mb-2">
          {PRESET_RATES.map((preset) => {
            const isSelected = !isNaN(numericRate) && Math.abs(numericRate - preset.value) < 0.001;
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => onRateChange(String(preset.value))}
                className={`py-1.5 px-1 text-[10px] sm:text-[11px] font-bold rounded-lg border transition cursor-pointer text-center truncate ${
                  isSelected
                    ? "bg-luxury-gold/25 border-luxury-gold text-luxury-gold-bright ring-1 ring-luxury-gold/60"
                    : "bg-black/50 border-white/10 text-neutral-300 hover:bg-white/[0.06] hover:border-white/25"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="relative">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-neutral-400">
            <Percent className="h-3.5 w-3.5" />
          </div>
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            required
            placeholder="2.0, 2.5, 3.0 or custom rate"
            value={rate}
            onChange={(e) => onRateChange(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-black/60 pl-8 pr-24 py-2 text-xs font-mono font-bold text-white placeholder:text-neutral-500 focus:border-luxury-gold focus:outline-none"
          />
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-[11px] font-medium text-neutral-400">
            % per month
          </div>
        </div>
      </div>

      {/* Interest Calculation Method */}
      <div>
        <span className="block text-[10px] sm:text-xs font-bold uppercase text-neutral-300 mb-1.5">
          Interest Calculation Method
        </span>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Interest Calculation Method">
          <button
            type="button"
            role="radio"
            aria-checked={interestMode === "yearly_compound"}
            onClick={() => onInterestModeChange("yearly_compound")}
            className={`py-2 px-3 rounded-xl border text-left transition cursor-pointer ${
              interestMode === "yearly_compound"
                ? "bg-luxury-gold/20 border-luxury-gold text-white ring-1 ring-luxury-gold/60"
                : "bg-black/50 border-white/10 text-neutral-300 hover:bg-white/[0.05]"
            }`}
          >
            <span className="block text-xs font-bold text-luxury-gold-champagne">Yearly Compound</span>
            <span className="block text-[10px] text-neutral-400 mt-0.5">Adds to capital every 12 mo</span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={interestMode === "simple"}
            onClick={() => onInterestModeChange("simple")}
            className={`py-2 px-3 rounded-xl border text-left transition cursor-pointer ${
              interestMode === "simple"
                ? "bg-luxury-gold/20 border-luxury-gold text-white ring-1 ring-luxury-gold/60"
                : "bg-black/50 border-white/10 text-neutral-300 hover:bg-white/[0.05]"
            }`}
          >
            <span className="block text-xs font-bold text-luxury-gold-champagne">Simple Interest</span>
            <span className="block text-[10px] text-neutral-400 mt-0.5">Original principal only</span>
          </button>
        </div>
      </div>
    </div>
  );
}
