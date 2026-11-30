import React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[#e6e3da] bg-white shadow-sm dark:border-[#253129] dark:bg-[#171f1a]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
}) {
  const variants = {
    primary:
      "bg-brand-700 text-white hover:bg-brand-800 disabled:bg-brand-700/50 dark:bg-brand-600 dark:hover:bg-brand-700",
    secondary:
      "bg-[#f1efe7] text-[#1c1917] hover:bg-[#e7e4d8] dark:bg-[#232f27] dark:text-[#ecebe4] dark:hover:bg-[#2d3b32]",
    outline:
      "border border-[#dcd8cc] bg-transparent text-[#1c1917] hover:bg-[#f4f2eb] dark:border-[#2e3d33] dark:text-[#ecebe4] dark:hover:bg-[#1f2a23]",
    ghost:
      "bg-transparent text-[#44403c] hover:bg-[#f1efe7] dark:text-[#c7c5bc] dark:hover:bg-[#212c25]",
    danger:
      "bg-red-600 text-white hover:bg-red-700 disabled:bg-red-600/50",
  };
  const sizes = {
    sm: "h-8 px-2.5 text-xs gap-1.5",
    md: "h-9 px-3.5 text-sm gap-2",
    lg: "h-10 px-5 text-sm gap-2",
  };
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center rounded-lg font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-brand-600/40 disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Badge({
  variant = "neutral",
  className,
  children,
}: {
  variant?: "neutral" | "green" | "amber" | "red" | "blue";
  className?: string;
  children: React.ReactNode;
}) {
  const styles = {
    neutral: "bg-[#f1efe7] text-[#44403c] dark:bg-[#243028] dark:text-[#d4d2c8]",
    green: "bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60",
    amber: "bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60",
    red: "bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800/60",
    blue: "bg-sky-50 text-sky-800 border border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
        styles[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-9 w-full rounded-lg border border-[#dad6ca] bg-white px-3 text-sm text-[#1c1917] placeholder:text-[#8c887e] focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20 dark:border-[#2e3d33] dark:bg-[#111613] dark:text-[#ecebe4]",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-9 w-full rounded-lg border border-[#dad6ca] bg-white px-2.5 text-sm text-[#1c1917] focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20 dark:border-[#2e3d33] dark:bg-[#111613] dark:text-[#ecebe4]",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function ProgressBar({
  value,
  max,
  colorClass = "bg-brand-600",
}: {
  value: number;
  max: number;
  colorClass?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-[#eceae0] dark:bg-[#232f27]">
      <div
        className={cn("h-full rounded-full transition-all duration-300", colorClass)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  maxWidth = "max-w-2xl",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
      <div
        className={cn(
          "max-h-[90vh] w-full overflow-y-auto rounded-2xl border border-[#e6e3da] bg-white p-5 shadow-xl dark:border-[#27342b] dark:bg-[#171f1a]",
          maxWidth
        )}
      >
        <div className="mb-4 flex items-center justify-between border-b border-[#eceae0] pb-3 dark:border-[#253129]">
          <h3 className="text-base font-semibold text-[#1c1917] dark:text-[#ecebe4]">{title}</h3>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-[#6b675f] hover:bg-[#f1efe7] dark:hover:bg-[#243028]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function AlertBox({
  variant = "info",
  title,
  children,
}: {
  variant?: "info" | "warning" | "error" | "success";
  title?: string;
  children: React.ReactNode;
}) {
  const map = {
    info: {
      cls: "border-sky-200 bg-sky-50/70 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200",
      Icon: Info,
    },
    warning: {
      cls: "border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200",
      Icon: AlertCircle,
    },
    error: {
      cls: "border-red-200 bg-red-50/80 text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200",
      Icon: AlertCircle,
    },
    success: {
      cls: "border-emerald-200 bg-emerald-50/80 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200",
      Icon: CheckCircle2,
    },
  };
  const { cls, Icon } = map[variant];
  return (
    <div className={cn("flex gap-3 rounded-xl border p-3.5 text-sm", cls)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        <div className="text-xs leading-relaxed opacity-95">{children}</div>
      </div>
    </div>
  );
}
