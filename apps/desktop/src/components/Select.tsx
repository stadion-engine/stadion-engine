// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useId, useMemo, useRef, useState } from "react";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SelectProps {
  id?: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  "aria-label"?: string;
  className?: string;
}

/** Custom listbox select — styled trigger + panel (not the native OS popup). */
export function Select({
  id,
  value,
  options,
  onChange,
  disabled = false,
  "aria-label": ariaLabel,
  className,
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();
  const autoId = useId();
  const triggerId = id ?? autoId;

  const selectedIndex = useMemo(
    () =>
      Math.max(
        0,
        options.findIndex((option) => option.value === value),
      ),
    [options, value],
  );
  const selected = options[selectedIndex] ?? options[0];
  const minWidthCh = useMemo(() => {
    const longest = options.reduce((max, option) => Math.max(max, option.label.length), 0);
    return Math.min(Math.max(longest + 2, 10), 32);
  }, [options]);

  useEffect(() => {
    if (!open) return;
    setActive(selectedIndex);
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [open, selectedIndex]);

  function choose(next: string) {
    const option = options.find((entry) => entry.value === next);
    if (!option || option.disabled) return;
    onChange(next);
    setOpen(false);
  }

  return (
    <div
      className={["select", className].filter(Boolean).join(" ")}
      ref={rootRef}
      data-open={open ? "true" : "false"}
      style={{ minWidth: `${minWidthCh}ch` }}
    >
      <button
        type="button"
        id={triggerId}
        className="select-trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        onClick={() => {
          if (!disabled) setOpen((current) => !current);
        }}
        onKeyDown={(event) => {
          if (disabled) return;
          if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className="select-value">{selected?.label ?? ""}</span>
        <span className="select-chevron" aria-hidden />
      </button>
      {open ? (
        <ul
          id={listId}
          className="select-panel"
          role="listbox"
          aria-labelledby={triggerId}
          tabIndex={-1}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              setOpen(false);
              return;
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((i) => Math.min(i + 1, options.length - 1));
              return;
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((i) => Math.max(i - 1, 0));
              return;
            }
            if (event.key === "Enter") {
              event.preventDefault();
              const option = options[active];
              if (option && !option.disabled) choose(option.value);
            }
          }}
        >
          {options.map((option, index) => {
            const isSelected = option.value === value;
            return (
              <li key={option.value} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={option.disabled ? true : undefined}
                  disabled={option.disabled}
                  className={`select-option${isSelected ? " is-selected" : ""}${index === active ? " is-active" : ""}`}
                  onMouseEnter={() => {
                    if (!option.disabled) setActive(index);
                  }}
                  onMouseDown={(event) => {
                    // Prevent the closing panel from letting this click hit the trigger
                    // (which would toggle the list open again).
                    event.preventDefault();
                    event.stopPropagation();
                    choose(option.value);
                  }}
                >
                  {option.label}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
