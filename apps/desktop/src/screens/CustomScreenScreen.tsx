// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AddWidgetModal } from "../customScreens/AddWidgetModal";
import { reorderItems } from "../customScreens/storage";
import {
  WIDGET_HEIGHT_MAX,
  WIDGET_HEIGHT_MIN,
  WIDGET_HEIGHT_STEP,
  WIDGET_SPANS,
  type AnyWidgetInstance,
  type CustomScreenDef,
  type WidgetSpan,
} from "../customScreens/types";
import { WidgetConfigModal } from "../customScreens/WidgetConfigModal";
import { useLocale } from "../i18n/LocaleProvider";
import { CustomWidgetCard } from "../widgets/catalog/renderCustomWidget";
import type { WidgetRenderContext } from "../widgets/registry";

interface CustomScreenScreenProps {
  screen: CustomScreenDef;
  ctx: WidgetRenderContext;
  initialEditing?: boolean;
  onRename: (name: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onAddWidget: (widget: AnyWidgetInstance) => void;
  onUpdateWidget: (widgetId: string, updated: AnyWidgetInstance) => void;
  onSetWidgetSpan: (widgetId: string, span: WidgetSpan) => void;
  onSetWidgetHeight: (widgetId: string, height: number | undefined) => void;
  onRemoveWidget: (widgetId: string) => void;
  onReorderWidgets: (fromIndex: number, toIndex: number) => void;
}

const SPAN_SHORT_KEY: Record<WidgetSpan, string> = {
  4: "desktop.customScreens.span.thirdShort",
  6: "desktop.customScreens.span.halfShort",
  8: "desktop.customScreens.span.twoThirdsShort",
  12: "desktop.customScreens.span.fullShort",
};

const MASONRY_ROW_UNIT_PX = 4;
const MASONRY_ROW_GAP_PX = 16;

interface MasonryWidgetSlotProps {
  slotRef?: (el: HTMLDivElement | null) => void;
  className: string;
  draggable: boolean;
  editing: boolean;
  hasFixedHeight: boolean;
  resizeHint: string;
  onResizeHeight: (height: number | undefined) => void;
  onDragStart: (event: React.DragEvent<HTMLDivElement>) => void;
  onDragOver: (event: React.DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (event: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  floatingToolbar?: ReactNode;
  renderCard: (heightOverride?: number) => ReactNode;
}

/**
 * Measures the widget's natural height so CSS Grid (`grid-auto-flow: dense` +
 * fine-grained `grid-auto-rows`) packs shorter siblings tightly underneath
 * without leaving blank gaps next to taller widgets.
 */
function MasonryWidgetSlot({
  slotRef,
  className,
  draggable,
  editing,
  hasFixedHeight,
  resizeHint,
  onResizeHeight,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  floatingToolbar,
  renderCard,
}: MasonryWidgetSlotProps) {
  const measureRef = useRef<HTMLDivElement | null>(null);
  const [rowSpan, setRowSpan] = useState<number | null>(null);
  const [resizingHeight, setResizingHeight] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = measureRef.current;
    if (!el) return;

    const update = () => {
      const height = el.getBoundingClientRect().height;
      if (height <= 0) return;
      const next = Math.max(1, Math.ceil((height + MASONRY_ROW_GAP_PX) / MASONRY_ROW_UNIT_PX));
      setRowSpan((prev) => (prev === next ? prev : next));
    };

    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const root = measureRef.current;
    if (!root) return;

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.deltaY === 0) return;

      let node = event.target instanceof HTMLElement ? event.target : null;
      let scrollEl: HTMLElement | null = null;
      while (node && node !== root) {
        if (node.scrollHeight > node.clientHeight + 1) {
          const oy = window.getComputedStyle(node).overflowY;
          if (oy === "auto" || oy === "scroll") {
            scrollEl = node;
            break;
          }
        }
        node = node.parentElement;
      }
      if (!scrollEl) return;

      const deltaY =
        event.deltaMode === 1
          ? event.deltaY * 16
          : event.deltaMode === 2
            ? event.deltaY * scrollEl.clientHeight
            : event.deltaY;

      const canScrollDown =
        deltaY > 0 && scrollEl.scrollTop + scrollEl.clientHeight < scrollEl.scrollHeight - 1;
      const canScrollUp = deltaY < 0 && scrollEl.scrollTop > 0;

      if (canScrollDown || canScrollUp) {
        event.preventDefault();
        event.stopPropagation();
        scrollEl.scrollTop += deltaY;
      }
    };

    root.addEventListener("wheel", onWheel, { passive: false });
    return () => root.removeEventListener("wheel", onWheel);
  }, []);

  function startResize(event: React.PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    const el = measureRef.current;
    if (!el) return;

    const startY = event.clientY;
    const widgetEl = el.querySelector<HTMLElement>(".widget");
    const startHeight = widgetEl
      ? widgetEl.getBoundingClientRect().height
      : el.getBoundingClientRect().height;
    let latestHeight = Math.max(
      WIDGET_HEIGHT_MIN,
      Math.min(
        WIDGET_HEIGHT_MAX,
        Math.round(startHeight / WIDGET_HEIGHT_STEP) * WIDGET_HEIGHT_STEP,
      ),
    );
    setResizingHeight(latestHeight);

    const onPointerMove = (moveEvent: PointerEvent) => {
      const delta = moveEvent.clientY - startY;
      const snapped = Math.round((startHeight + delta) / WIDGET_HEIGHT_STEP) * WIDGET_HEIGHT_STEP;
      latestHeight = Math.max(WIDGET_HEIGHT_MIN, Math.min(WIDGET_HEIGHT_MAX, snapped));
      setResizingHeight(latestHeight);
    };

    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      setResizingHeight(null);
      onResizeHeight(latestHeight);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
  }

  return (
    <div
      ref={slotRef}
      className={`${className}${resizingHeight !== null ? " is-resizing" : ""}`}
      style={rowSpan !== null ? { gridRowEnd: `span ${rowSpan}` } : undefined}
      draggable={draggable && resizingHeight === null}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      <div ref={measureRef} className="cs-widget-measure">
        {editing ? floatingToolbar : null}
        {renderCard(resizingHeight ?? undefined)}
        {editing ? (
          <button
            type="button"
            className={`cs-resize-handle${hasFixedHeight ? " has-fixed" : ""}`}
            title={resizeHint}
            aria-label={resizeHint}
            onPointerDown={startResize}
            onDoubleClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onResizeHeight(undefined);
            }}
          >
            <span className="cs-resize-bar" aria-hidden="true" />
            {resizingHeight !== null ? (
              <span className="cs-resize-badge">{resizingHeight}px</span>
            ) : null}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function CustomScreenScreen({
  screen,
  ctx,
  initialEditing = false,
  onRename,
  onDuplicate,
  onDelete,
  onAddWidget,
  onUpdateWidget,
  onSetWidgetSpan,
  onSetWidgetHeight,
  onRemoveWidget,
  onReorderWidgets,
}: CustomScreenScreenProps) {
  const { t } = useLocale();
  const [editing, setEditing] = useState(initialEditing);
  const [nameDraft, setNameDraft] = useState(screen.name);
  const [addOpen, setAddOpen] = useState(false);
  const [configuringWidget, setConfiguringWidget] = useState<AnyWidgetInstance | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [previewOrder, setPreviewOrder] = useState<string[] | null>(null);
  const slotRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevRectsRef = useRef<Map<string, DOMRect> | null>(null);
  const lastSwapRef = useRef<{ targetId: string; at: number } | null>(null);
  const droppedRef = useRef(false);

  const captureSlotRects = () => {
    const rects = new Map<string, DOMRect>();
    for (const [id, el] of slotRefs.current) {
      rects.set(id, el.getBoundingClientRect());
    }
    prevRectsRef.current = rects;
  };

  useLayoutEffect(() => {
    const prevRects = prevRectsRef.current;
    prevRectsRef.current = null;
    if (!prevRects) return;

    for (const [id, el] of slotRefs.current) {
      if (id === draggingId) continue;
      const prev = prevRects.get(id);
      if (!prev) continue;
      const next = el.getBoundingClientRect();
      const dx = prev.left - next.left;
      const dy = prev.top - next.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;

      el.style.transition = "none";
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      void el.getBoundingClientRect();
      el.style.transition = "transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)";
      el.style.transform = "";
      const cleanup = (event: TransitionEvent) => {
        if (event.target !== el) return;
        el.style.transition = "";
        el.removeEventListener("transitionend", cleanup);
      };
      el.addEventListener("transitionend", cleanup);
    }
  }, [previewOrder]);

  const displayedWidgets = (() => {
    if (!previewOrder) return screen.widgets;
    const byId = new Map(screen.widgets.map((w) => [w.id, w]));
    return previewOrder
      .map((id) => byId.get(id))
      .filter((w): w is AnyWidgetInstance => w !== undefined);
  })();

  useEffect(() => {
    setNameDraft(screen.name);
    setConfirmDelete(false);
  }, [screen.id, screen.name]);

  useEffect(() => {
    if (initialEditing) setEditing(true);
  }, [initialEditing, screen.id]);

  function commitRename() {
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== screen.name) {
      onRename(trimmed);
    } else {
      setNameDraft(screen.name);
    }
  }

  return (
    <div className={`screen custom-screen${editing ? " is-editing" : ""}`}>
      <header className="cs-header">
        <div className="cs-header-left">
          {editing ? (
            <input
              type="text"
              className="cs-name-input"
              value={nameDraft}
              maxLength={40}
              aria-label={t("desktop.customScreens.nameLabel")}
              onChange={(event) => setNameDraft(event.target.value)}
              onBlur={commitRename}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.currentTarget.blur();
                }
              }}
            />
          ) : (
            <h2 className="cs-title">{screen.name}</h2>
          )}
          <span className="cs-widget-count muted">
            {t("desktop.customScreens.widgetCount", { count: screen.widgets.length })}
          </span>
        </div>

        <div className="cs-header-actions">
          {editing ? (
            <>
              <button type="button" className="btn btn-compact" onClick={() => setAddOpen(true)}>
                + {t("desktop.customScreens.addWidget")}
              </button>
              <button type="button" className="btn btn-secondary btn-compact" onClick={onDuplicate}>
                {t("desktop.customScreens.duplicate")}
              </button>
              {confirmDelete ? (
                <span className="cs-delete-confirm">
                  <button type="button" className="btn btn-danger btn-compact" onClick={onDelete}>
                    {t("desktop.customScreens.confirmDelete")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    onClick={() => setConfirmDelete(false)}
                  >
                    {t("desktop.cancel")}
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-compact"
                  onClick={() => setConfirmDelete(true)}
                >
                  {t("desktop.customScreens.delete")}
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                onClick={() => {
                  commitRename();
                  setEditing(false);
                }}
              >
                {t("desktop.customScreens.doneEditing")}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              onClick={() => setEditing(true)}
            >
              {t("desktop.customScreens.editScreen")}
            </button>
          )}
        </div>
      </header>

      {screen.widgets.length === 0 ? (
        <div className="cs-empty-state">
          <p className="cs-empty-title">{t("desktop.customScreens.emptyTitle")}</p>
          <p className="muted">{t("desktop.customScreens.emptyHint")}</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setEditing(true);
              setAddOpen(true);
            }}
          >
            + {t("desktop.customScreens.addFirstWidget")}
          </button>
        </div>
      ) : (
        <div
          className="cs-widget-grid"
          onDragOver={(event) => {
            if (!editing || !draggingId) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
          }}
          onDrop={(event) => {
            if (!editing || !draggingId || !previewOrder) return;
            event.preventDefault();
            droppedRef.current = true;
            const originalIndex = screen.widgets.findIndex((w) => w.id === draggingId);
            const finalIndex = previewOrder.indexOf(draggingId);
            if (originalIndex !== -1 && finalIndex !== -1 && originalIndex !== finalIndex) {
              onReorderWidgets(originalIndex, finalIndex);
            }
            setDraggingId(null);
            setPreviewOrder(null);
            lastSwapRef.current = null;
          }}
        >
          {displayedWidgets.map((widget) => {
            const isDragging = draggingId === widget.id;

            const floatingToolbar = editing ? (
              <div className="cs-widget-controls cs-widget-controls--floating">
                <span
                  className="cs-ctrl-btn cs-drag-btn"
                  title={t("desktop.customScreens.dragHint")}
                  aria-label={t("desktop.customScreens.dragHint")}
                >
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M8 2v12M2 8h12M6 4l2-2 2 2M6 12l2 2 2-2M4 6L2 8l2 2M12 6l2 2-2 2" />
                  </svg>
                </span>
                <span
                  className="cs-span-switcher"
                  role="group"
                  aria-label={t("desktop.customScreens.widthLabel")}
                >
                  {WIDGET_SPANS.map((spanOption) => (
                    <button
                      key={spanOption}
                      type="button"
                      className={`cs-ctrl-btn${widget.span === spanOption ? " active" : ""}`}
                      onClick={() => onSetWidgetSpan(widget.id, spanOption)}
                    >
                      {t(SPAN_SHORT_KEY[spanOption])}
                    </button>
                  ))}
                </span>
                <button
                  type="button"
                  className="cs-ctrl-btn"
                  title={t("desktop.customScreens.configure")}
                  aria-label={t("desktop.customScreens.configure")}
                  onClick={() => setConfiguringWidget(widget)}
                >
                  ⚙
                </button>
                <button
                  type="button"
                  className="cs-ctrl-btn cs-ctrl-btn--danger"
                  title={t("desktop.customScreens.removeWidget")}
                  aria-label={t("desktop.customScreens.removeWidget")}
                  onClick={() => onRemoveWidget(widget.id)}
                >
                  ✕
                </button>
              </div>
            ) : undefined;

            return (
              <MasonryWidgetSlot
                key={widget.id}
                slotRef={(el) => {
                  if (el) {
                    slotRefs.current.set(widget.id, el);
                  } else {
                    slotRefs.current.delete(widget.id);
                  }
                }}
                className={[
                  "cs-widget-slot",
                  `cs-span-${widget.span}`,
                  isDragging ? "is-dragging" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                draggable={editing}
                editing={editing}
                hasFixedHeight={widget.height !== undefined}
                resizeHint={t("desktop.customScreens.resizeHeightHint")}
                onResizeHeight={(height) => onSetWidgetHeight(widget.id, height)}
                onDragStart={(event) => {
                  if (!editing) return;
                  window.getSelection()?.removeAllRanges();
                  droppedRef.current = false;
                  lastSwapRef.current = null;
                  setDraggingId(widget.id);
                  setPreviewOrder(screen.widgets.map((w) => w.id));
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", widget.id);
                }}
                onDragOver={(event) => {
                  if (!editing || !draggingId) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  if (widget.id === draggingId || !previewOrder) return;
                  const now = performance.now();
                  if (lastSwapRef.current && now - lastSwapRef.current.at < 240) {
                    return;
                  }
                  const dragEl = slotRefs.current.get(draggingId);
                  const targetEl = slotRefs.current.get(widget.id);
                  if (dragEl && targetEl) {
                    const dragRect = dragEl.getBoundingClientRect();
                    const targetRect = targetEl.getBoundingClientRect();
                    const sameRow =
                      dragRect.bottom > targetRect.top + 16 &&
                      dragRect.top < targetRect.bottom - 16;

                    if (sameRow) {
                      const targetMidX = targetRect.left + targetRect.width * 0.5;
                      if (dragRect.left < targetRect.left && event.clientX < targetMidX) return;
                      if (dragRect.left > targetRect.left && event.clientX > targetMidX) return;
                    } else {
                      const targetMidY = targetRect.top + targetRect.height * 0.5;
                      if (dragRect.top < targetRect.top && event.clientY < targetMidY) return;
                      if (dragRect.top > targetRect.top && event.clientY > targetMidY) return;
                    }
                  }
                  const fromIndex = previewOrder.indexOf(draggingId);
                  const toIndex = previewOrder.indexOf(widget.id);
                  if (fromIndex !== -1 && toIndex !== -1 && fromIndex !== toIndex) {
                    captureSlotRects();
                    lastSwapRef.current = { targetId: widget.id, at: now };
                    setPreviewOrder(reorderItems(previewOrder, fromIndex, toIndex));
                  }
                }}
                onDragLeave={() => {}}
                onDrop={() => {}}
                onDragEnd={() => {
                  if (!droppedRef.current && previewOrder) {
                    captureSlotRects();
                  }
                  setDraggingId(null);
                  setPreviewOrder(null);
                  lastSwapRef.current = null;
                  droppedRef.current = false;
                }}
                floatingToolbar={floatingToolbar}
                renderCard={(heightOverride) => (
                  <CustomWidgetCard
                    instance={widget}
                    ctx={ctx}
                    heightOverride={heightOverride}
                    className={editing ? "widget--editing" : undefined}
                    onPatchConfig={(patch) =>
                      onUpdateWidget(widget.id, {
                        ...widget,
                        config: { ...widget.config, ...patch },
                      } as AnyWidgetInstance)
                    }
                  />
                )}
              />
            );
          })}
        </div>
      )}

      <AddWidgetModal
        open={addOpen}
        season={ctx.season}
        onClose={() => setAddOpen(false)}
        onAdd={onAddWidget}
      />

      <WidgetConfigModal
        widget={configuringWidget}
        season={ctx.season}
        onClose={() => setConfiguringWidget(null)}
        onSave={(updated) => onUpdateWidget(updated.id, updated)}
      />
    </div>
  );
}
