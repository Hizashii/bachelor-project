import type { ReactNode } from "react";
import "./operational.css";

type PageHeaderProps = {
  title: string;
  description: string;
  action?: ReactNode;
};

export function PageHeader({ title, description, action }: PageHeaderProps) {
  return (
    <header className="mb-8 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end">
      <div>
        <h1>{title}</h1>
        <p className="mb-0 max-w-[70ch] text-freight-muted [line-height:1.55]">
          {description}
        </p>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}

type EmptyStateProps = {
  title: string;
  description: string;
  children?: ReactNode;
  labelledBy?: string;
};

export function EmptyState({
  title,
  description,
  children,
  labelledBy,
}: EmptyStateProps) {
  return (
    <section
      className="flex flex-col items-start justify-between gap-6 rounded-freight-panel border border-t-2 border-freight-gold border-t-freight-gold bg-white p-4 sm:flex-row sm:p-8"
      aria-labelledby={labelledBy}
    >
      <div className="max-w-[65ch]">
        <h2 className="mb-2 text-[1.4rem]" id={labelledBy}>
          {title}
        </h2>
        <p className="mb-0 text-freight-muted [line-height:1.55]">
          {description}
        </p>
      </div>
      {children ? (
        <div className="flex shrink-0 flex-wrap justify-start gap-2 sm:justify-end">
          {children}
        </div>
      ) : null}
    </section>
  );
}

export function StatusBadge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "success" | "warning" | "danger";
  children: ReactNode;
}) {
  const toneClass = {
    neutral: "text-freight-muted",
    success: "text-freight-success",
    warning: "text-freight-warning",
    danger: "text-freight-danger",
  }[tone];
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full border border-current px-2 py-1 text-xs font-bold leading-none ${toneClass}`}
    >
      {children}
    </span>
  );
}

export function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2 [&>label]:text-xs [&>label]:font-bold [&>label]:uppercase [&>label]:tracking-[0.08em] [&>label]:text-freight-muted [&_input]:min-h-11 [&_input]:min-w-0 [&_input]:w-full [&_input]:rounded-md [&_input]:border [&_input]:border-freight-border-strong [&_input]:bg-white [&_input]:px-3 [&_input]:py-2 [&_input]:text-freight-ink [&_input:disabled]:bg-freight-disabled [&_input:disabled]:text-freight-muted [&_select]:min-h-11 [&_select]:min-w-0 [&_select]:w-full [&_select]:rounded-md [&_select]:border [&_select]:border-freight-border-strong [&_select]:bg-white [&_select]:px-3 [&_select]:py-2 [&_select]:text-freight-ink [&_select:disabled]:bg-freight-disabled [&_select:disabled]:text-freight-muted [&_textarea]:min-h-11 [&_textarea]:min-w-0 [&_textarea]:w-full [&_textarea]:rounded-md [&_textarea]:border [&_textarea]:border-freight-border-strong [&_textarea]:bg-white [&_textarea]:px-3 [&_textarea]:py-2 [&_textarea]:text-freight-ink [&_textarea:disabled]:bg-freight-disabled [&_textarea:disabled]:text-freight-muted">
      <label className="field-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
    </div>
  );
}

export function ActionBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-wrap items-center gap-3 [&_small]:block [&_small]:max-w-[22rem] [&_small]:text-freight-muted ${className ?? ""}`.trim()}
    >
      {children}
    </div>
  );
}

export function TableFrame({
  children,
  labelledBy,
  ariaLabel,
}: {
  children: ReactNode;
  labelledBy?: string;
  ariaLabel?: string;
}) {
  return (
    <section
      className="table-frame min-w-0 overflow-x-auto"
      aria-labelledby={labelledBy}
      aria-label={ariaLabel}
    >
      {children}
    </section>
  );
}
