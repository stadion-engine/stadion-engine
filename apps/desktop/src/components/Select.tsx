// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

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

const PANEL_GAP = 4;
const VIEW_PAD = 8;
const MIN_PANEL_SPACE = 120;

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
  const [panelCoords, setPanelCoords] = useState<{
    top: number;
    left: number;
    minWidth: number;
    maxHeight: number;
  } | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLUListElement | null>(null);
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

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) {
      setPanelCoords(null);
      return;
    }

    function sync() {
      const trigger = triggerRef.current;
      const panel = panelRef.current;
      if (!trigger) return;

      const rect = trigger.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - VIEW_PAD;
      const spaceAbove = rect.top - VIEW_PAD;
      const measuredHeight = panel?.getBoundingClientRect().height ?? 0;
      const placeAbove = spaceBelow < MIN_PANEL_SPACE && spaceAbove > spaceBelow;

      const maxHeight = Math.max(48, placeAbove ? spaceAbove - PANEL_GAP : spaceBelow - PANEL_GAP);
      const usedHeight = measuredHeight > 0 ? Math.min(measuredHeight, maxHeight) : maxHeight;
      const top = placeAbove
        ? Math.max(VIEW_PAD, rect.top - PANEL_GAP - usedHeight)
        : rect.bottom + PANEL_GAP;

      const width = Math.max(rect.width, panel?.offsetWidth ?? rect.width);
      let left = rect.left;
      if (left + width > window.innerWidth - VIEW_PAD) {
        left = Math.max(VIEW_PAD, window.innerWidth - width - VIEW_PAD);
      }

      setPanelCoords({
        top,
        left,
        minWidth: rect.width,
        maxHeight,
      });
    }

    sync();
    const frame = window.requestAnimationFrame(sync);
    window.addEventListener("resize", sync);
    window.addEventListener("scroll", sync, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", sync);
      window.removeEventListener("scroll", sync, true);
    };
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    setActive(selectedIndex);
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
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
        ref={triggerRef}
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
      {open
        ? createPortal(
            <ul
              ref={panelRef}
              id={listId}
              className="select-panel select-panel--portal"
              role="listbox"
              aria-labelledby={triggerId}
              tabIndex={-1}
              style={
                panelCoords
                  ? {
                      top: panelCoords.top,
                      left: panelCoords.left,
                      minWidth: panelCoords.minWidth,
                      maxHeight: panelCoords.maxHeight,
                      visibility: "visible",
                    }
                  : {
                      top: 0,
                      left: 0,
                      visibility: "hidden",
                    }
              }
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
            </ul>,
            document.body,
          )
        : null}
    </div>
  );
}
