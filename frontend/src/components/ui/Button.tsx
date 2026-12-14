import type { ButtonHTMLAttributes, ReactNode } from "react";
import { LoaderCircle } from "lucide-react";

type ButtonVariant = "primary" | "secondary" | "quiet" | "danger" | "sun";
type ButtonSize = "sm" | "md";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
};

export const Button = ({
  variant = "secondary",
  size = "md",
  loading = false,
  icon,
  className = "",
  children,
  disabled,
  ...props
}: ButtonProps) => (
  <button
    type="button"
    className={`btn btn-${variant} btn-${size} ${className}`.trim()}
    disabled={disabled || loading}
    {...props}
  >
    {loading ? <LoaderCircle size={14} className="spin" /> : icon}
    {children}
  </button>
);

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
};

export const IconButton = ({
  label,
  className = "",
  children,
  ...props
}: IconButtonProps) => (
  <button
    type="button"
    className={`icon-btn ${className}`.trim()}
    aria-label={label}
    title={label}
    {...props}
  >
    {children}
  </button>
);
