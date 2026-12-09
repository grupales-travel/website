"use client";

import { useEffect, useState } from "react";
import { Moon, Sun, Contrast } from "lucide-react";

export type PanelThemeMode = "dark" | "light" | "mixed";

const STORAGE_KEY = "grupales_panel_theme";

export function usePanelTheme() {
  const [theme, setTheme] = useState<PanelThemeMode>("dark");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as PanelThemeMode | null;
      if (saved === "dark" || saved === "light" || saved === "mixed") {
        setTheme(saved);
      }
    } catch {}
  }, []);

  const updateTheme = (next: PanelThemeMode) => {
    setTheme(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  };

  return { theme, setTheme: updateTheme };
}

export function PanelThemeToggle({
  theme,
  onChange,
}: {
  theme: PanelThemeMode;
  onChange: (mode: PanelThemeMode) => void;
}) {
  const options: { id: PanelThemeMode; label: string; icon: typeof Moon }[] = [
    { id: "dark", label: "Negro", icon: Moon },
    { id: "light", label: "Blanco", icon: Sun },
    { id: "mixed", label: "Mixto", icon: Contrast },
  ];

  return (
    <div className="space-y-1.5">
      <p className="text-[10px] font-bold uppercase tracking-widest opacity-50 px-1">
        Apariencia del Panel
      </p>
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/20 border border-white/10">
        {options.map((opt) => {
          const Icon = opt.icon;
          const active = theme === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              title={`Modo ${opt.label}`}
              className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                active
                  ? "bg-[#ba8728] text-white shadow-sm"
                  : "text-white/60 hover:text-white hover:bg-white/10"
              }`}
            >
              <Icon size={12} />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
