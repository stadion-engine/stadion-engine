// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AddWidgetModal } from "../customScreens/AddWidgetModal";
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
  renderCard: (heightOverride?: number) => ReactNode;
}

/**
 * Measures the widget's natural height so CSS Grid (`grid-auto-flow: dense` +
 * fine-grained `grid-auto-rows`) packs shorter siblings tightly underneath
 * without leaving blank gaps next to taller widgets.
 */
function MasonryWidgetSlot({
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
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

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
        <div className="cs-widget-grid">
          {screen.widgets.map((widget, index) => {
            const isDragging = dragIndex === index;
            const isDragOver = dragOverIndex === index && dragIndex !== null && dragIndex !== index;

            const editActions = editing ? (
              <div className="cs-widget-controls">
                <span
                  className="cs-drag-handle"
                  title={t("desktop.customScreens.dragHint")}
                  aria-hidden="true"
                >
                  ⋮⋮
                </span>
                <button
                  type="button"
                  className="cs-ctrl-btn"
                  disabled={index === 0}
                  title={t("desktop.customScreens.moveBack")}
                  aria-label={t("desktop.customScreens.moveBack")}
                  onClick={() => onReorderWidgets(index, index - 1)}
                >
                  ←
                </button>
                <button
                  type="button"
                  className="cs-ctrl-btn"
                  disabled={index === screen.widgets.length - 1}
                  title={t("desktop.customScreens.moveForward")}
                  aria-label={t("desktop.customScreens.moveForward")}
                  onClick={() => onReorderWidgets(index, index + 1)}
                >
                  →
                </button>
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
                className={[
                  "cs-widget-slot",
                  `cs-span-${widget.span}`,
                  isDragging ? "is-dragging" : "",
                  isDragOver ? "is-drag-over" : "",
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
                  setDragIndex(index);
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", widget.id);
                }}
                onDragOver={(event) => {
                  if (!editing || dragIndex === null) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  if (dragOverIndex !== index) setDragOverIndex(index);
                }}
                onDragLeave={() => {
                  if (dragOverIndex === index) setDragOverIndex(null);
                }}
                onDrop={(event) => {
                  if (!editing || dragIndex === null) return;
                  event.preventDefault();
                  if (dragIndex !== index) {
                    onReorderWidgets(dragIndex, index);
                  }
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                renderCard={(heightOverride) => (
                  <CustomWidgetCard
                    instance={widget}
                    ctx={ctx}
                    actions={editActions}
                    heightOverride={heightOverride}
                    className={editing ? "widget--editing" : undefined}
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
