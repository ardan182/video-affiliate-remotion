import { LoaderCircle } from "lucide-react";

export const Spinner = ({ label = "Memuat…" }: { label?: string }) => (
  <span className="spinner" role="status" aria-live="polite">
    <LoaderCircle size={16} className="spin" />
    {label}
  </span>
);

export const Progress = ({
  value,
  label,
}: {
  value?: number;
  label?: string;
}) => (
  <div
    className={`progress ${value === undefined ? "is-indeterminate" : ""}`.trim()}
    role="progressbar"
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={value}
    aria-label={label ?? "Progres"}
  >
    <i style={{ width: value === undefined ? undefined : `${Math.min(100, Math.max(0, value))}%` }} />
  </div>
);
