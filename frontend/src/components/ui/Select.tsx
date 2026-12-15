import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  LoaderCircle,
  Play,
  Search,
  Square,
} from "lucide-react";

export type SelectOption = {
  value: string;
  label: string;
  description?: string;
};

type SelectProps = {
  ariaLabel: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  searchLabel?: string;
  emptyText?: string;
  disabled?: boolean;
  onPreview?: (value: string) => void;
  previewLabel?: (option: SelectOption) => string;
  previewDisabled?: boolean;
  previewBusyValue?: string | null;
  playingValue?: string | null;
  readyValue?: string | null;
  onStopPreview?: () => void;
};

export const Select = ({
  ariaLabel,
  value,
  options,
  onChange,
  placeholder = "Pilih…",
  searchPlaceholder = "Cari…",
  searchLabel,
  emptyText = "Tidak ada hasil yang cocok.",
  disabled = false,
  onPreview,
  previewLabel,
  previewDisabled = false,
  previewBusyValue = null,
  playingValue = null,
  readyValue = null,
  onStopPreview,
}: SelectProps) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeValue, setActiveValue] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = options.find((option) => option.value === value);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((option) =>
      `${option.label} ${option.description ?? ""}`
        .toLowerCase()
        .includes(needle),
    );
  }, [options, query]);

  const close = (focusTrigger = false) => {
    setOpen(false);
    setQuery("");
    setActiveValue(null);
    if (focusTrigger) triggerRef.current?.focus();
  };

  const openList = () => {
    if (disabled || open) return;
    setOpen(true);
    setQuery("");
    setActiveValue(value || null);
  };

  const choose = (optionValue: string) => {
    onChange(optionValue);
    close(true);
  };

  // Fokus ke kotak cari + scroll opsi aktif/terpilih ke pandangan saat dibuka.
  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus({ preventScroll: true });
    const target = activeValue ?? value;
    if (target) {
      listRef.current
        ?.querySelector(`[data-value="${CSS.escape(target)}"]`)
        ?.scrollIntoView({ block: "nearest" });
    }
  }, [open, activeValue, value]);

  // Klik di luar menutup popover.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const moveActive = (delta: number) => {
    if (filtered.length === 0) return;
    const currentIndex = filtered.findIndex(
      (option) => option.value === activeValue,
    );
    const nextIndex =
      currentIndex < 0
        ? delta > 0
          ? 0
          : filtered.length - 1
        : Math.min(Math.max(currentIndex + delta, 0), filtered.length - 1);
    setActiveValue(filtered[nextIndex].value);
  };

  const onSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      moveActive(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = filtered.find((option) => option.value === activeValue);
      if (target) choose(target.value);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    }
  };

  return (
    <div className={`select ${open ? "is-open" : ""}`.trim()} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? close() : openList())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            openList();
          }
        }}
      >
        <span className="select-trigger-text">
          {selected ? (
            <>
              <span className="select-trigger-label">{selected.label}</span>
              {selected.description && (
                <small>{selected.description}</small>
              )}
            </>
          ) : (
            <span className="select-trigger-label is-placeholder">
              {placeholder}
            </span>
          )}
        </span>
        <ChevronDown size={15} className="select-chevron" />
      </button>

      {open && (
        <div className="select-pop">
          <div className="select-search">
            <Search size={13} />
            <input
              ref={searchRef}
              type="text"
              value={query}
              placeholder={searchPlaceholder}
              aria-label={searchLabel ?? searchPlaceholder}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveValue(null);
              }}
              onKeyDown={onSearchKeyDown}
            />
          </div>
          <div
            className="select-list"
            role="listbox"
            aria-label={ariaLabel}
            ref={listRef}
          >
            {filtered.map((option) => {
              const isSelected = option.value === value;
              const isActive = option.value === activeValue;
              const isPlaying = playingValue === option.value;
              const isBusy = previewBusyValue === option.value;
              const isReady = !isPlaying && readyValue === option.value;
              return (
                <div
                  key={option.value}
                  data-value={option.value}
                  role="option"
                  aria-selected={isSelected}
                  className={`select-option ${isSelected ? "is-selected" : ""} ${isActive ? "is-active" : ""}`.trim()}
                  onClick={() => choose(option.value)}
                  onMouseEnter={() => setActiveValue(option.value)}
                >
                  <span className="select-option-check">
                    {isSelected && <Check size={13} />}
                  </span>
                  <span className="select-option-text">
                    <span className="select-option-label">{option.label}</span>
                    {option.description && (
                      <small>{option.description}</small>
                    )}
                  </span>
                  {onPreview && (
                    <button
                      type="button"
                      className={`select-preview-btn ${isPlaying ? "is-playing" : ""} ${isReady ? "is-ready" : ""}`.trim()}
                      aria-label={
                        isPlaying
                          ? `Hentikan contoh suara ${option.label}`
                          : (previewLabel?.(option) ??
                            `Putar contoh ${option.label}`)
                      }
                      title={
                        isPlaying
                          ? "Hentikan contoh suara"
                          : "Putar contoh suara"
                      }
                      disabled={isPlaying ? false : previewDisabled}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (isPlaying) {
                          onStopPreview?.();
                        } else {
                          onPreview(option.value);
                        }
                      }}
                    >
                      {isBusy ? (
                        <LoaderCircle size={13} className="spin" />
                      ) : isPlaying ? (
                        <Square size={12} />
                      ) : (
                        <Play size={13} />
                      )}
                    </button>
                  )}
                </div>
              );
            })}
            {filtered.length === 0 && (
              <div className="select-empty">{emptyText}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
