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

interface PanelCoords {
  top: number;
  left: number;
  minWidth: number;
  maxHeight: number;
}

const PANEL_GAP = 4;
const VIEW_PAD = 8;
const MIN_PANEL_SPACE = 120;
/** Fallback panel height before the list has been measured (≈ 14rem). */
const ESTIMATED_PANEL_HEIGHT = 224;

function coordsFromTrigger(trigger: HTMLElement, panelHeight = 0): PanelCoords {
  const rect = trigger.getBoundingClientRect();
  const spaceBelow = window.innerHeight - rect.bottom - VIEW_PAD;
  const spaceAbove = rect.top - VIEW_PAD;
  const placeAbove = spaceBelow < MIN_PANEL_SPACE && spaceAbove > spaceBelow;
  const maxHeight = Math.max(48, placeAbove ? spaceAbove - PANEL_GAP : spaceBelow - PANEL_GAP);
  const usedHeight =
    panelHeight > 0
      ? Math.min(panelHeight, maxHeight)
      : Math.min(ESTIMATED_PANEL_HEIGHT, maxHeight);
  const top = placeAbove
    ? Math.max(VIEW_PAD, rect.top - PANEL_GAP - usedHeight)
    : rect.bottom + PANEL_GAP;

  const width = Math.max(rect.width, 0);
  let left = rect.left;
  if (left + width > window.innerWidth - VIEW_PAD) {
    left = Math.max(VIEW_PAD, window.innerWidth - width - VIEW_PAD);
  }

  return {
    top,
    left,
    minWidth: rect.width,
    maxHeight,
  };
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
  const [panelCoords, setPanelCoords] = useState<PanelCoords | null>(null);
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

  function closePanel() {
    setOpen(false);
    setPanelCoords(null);
  }

  function openPanel() {
    const trigger = triggerRef.current;
    if (!trigger) return;
    // Position before mount so the portal never paints at (0,0).
    setPanelCoords(coordsFromTrigger(trigger));
    setOpen(true);
  }

  useLayoutEffect(() => {
    if (!open) return;

    function sync() {
      const trigger = triggerRef.current;
      const panel = panelRef.current;
      if (!trigger) return;
      const measured = panel?.getBoundingClientRect().height ?? 0;
      const next = coordsFromTrigger(trigger, measured);
      setPanelCoords((prev) => {
        if (
          prev &&
          prev.top === next.top &&
          prev.left === next.left &&
          prev.minWidth === next.minWidth &&
          prev.maxHeight === next.maxHeight
        ) {
          return prev;
        }
        return next;
      });
    }

    sync();
    window.addEventListener("resize", sync);
    window.addEventListener("scroll", sync, true);
    return () => {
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
      closePanel();
    }
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [open, selectedIndex]);

  function choose(next: string) {
    const option = options.find((entry) => entry.value === next);
    if (!option || option.disabled) return;
    onChange(next);
    closePanel();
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
          if (disabled) return;
          if (open) closePanel();
          else openPanel();
        }}
        onKeyDown={(event) => {
          if (disabled) return;
          if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openPanel();
          }
        }}
      >
        <span className="select-value">{selected?.label ?? ""}</span>
        <span className="select-chevron" aria-hidden />
      </button>
      {open && panelCoords
        ? createPortal(
            <ul
              ref={panelRef}
              id={listId}
              className="select-panel select-panel--portal"
              role="listbox"
              aria-labelledby={triggerId}
              tabIndex={-1}
              style={{
                top: panelCoords.top,
                left: panelCoords.left,
                minWidth: panelCoords.minWidth,
                maxHeight: panelCoords.maxHeight,
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  closePanel();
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
