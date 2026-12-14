import type { ReactNode } from "react";

type BadgeTone = "neutral" | "ok" | "info" | "warn" | "bad";

export const Badge = ({
  tone = "neutral",
  children,
  dot = false,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  dot?: boolean;
}) => (
  <span className={`badge badge-${tone}`}>
    {dot && <i className="badge-dot" aria-hidden="true" />}
    {children}
  </span>
);
