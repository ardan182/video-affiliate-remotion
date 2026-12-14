import { Check } from "lucide-react";

type Option<T extends string> = {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
};

export const Segmented = <T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
}) => (
  <div className="segmented" role="group" aria-label={ariaLabel}>
    {options.map((option) => {
      const active = option.value === value;
      return (
        <button
          key={option.value}
          type="button"
          className={`segmented-item ${active ? "is-active" : ""} ${option.disabled ? "is-disabled" : ""}`.trim()}
          aria-pressed={active}
          aria-disabled={option.disabled || undefined}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
        >
          {active && <Check size={12} />}
          <span>{option.label}</span>
          {option.description && <small>{option.description}</small>}
        </button>
      );
    })}
  </div>
);
