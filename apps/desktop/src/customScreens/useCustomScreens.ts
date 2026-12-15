// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildDefaultCustomScreens,
  createCustomScreen,
  generateId,
  hasStoredCustomScreensInLocalStorage,
  isTauriRuntime,
  loadCustomScreensFromDisk,
  loadCustomScreensFromLocalStorage,
  reorderItems,
  saveCustomScreensToDisk,
  saveCustomScreensToLocalStorage,
  type DefaultScreenNames,
} from "./storage";
import type { AnyWidgetInstance, CustomScreenDef, ScreenTemplateId, WidgetSpan } from "./types";

export interface UseCustomScreensResult {
  screens: CustomScreenDef[];
  addScreen: (name: string, template?: ScreenTemplateId) => CustomScreenDef;
  renameScreen: (screenId: string, name: string) => void;
  duplicateScreen: (screenId: string, copySuffix: string) => CustomScreenDef | null;
  deleteScreen: (screenId: string) => void;
  addWidget: (screenId: string, widget: AnyWidgetInstance) => void;
  updateWidget: (
    screenId: string,
    widgetId: string,
    updater: (current: AnyWidgetInstance) => AnyWidgetInstance,
  ) => void;
  setWidgetSpan: (screenId: string, widgetId: string, span: WidgetSpan) => void;
  setWidgetHeight: (screenId: string, widgetId: string, height: number | undefined) => void;
  removeWidget: (screenId: string, widgetId: string) => void;
  reorderWidgets: (screenId: string, fromIndex: number, toIndex: number) => void;
  reorderScreens: (fromIndex: number, toIndex: number) => void;
}

export function useCustomScreens(defaultNames?: DefaultScreenNames | null): UseCustomScreensResult {
  const [screens, setScreens] = useState<CustomScreenDef[]>(() =>
    isTauriRuntime() ? [] : loadCustomScreensFromLocalStorage(),
  );
  const [diskState, setDiskState] = useState<"pending" | "loaded" | "missing">(() =>
    isTauriRuntime() ? "pending" : "missing",
  );
  const seededRef = useRef(false);

  // On Tauri desktop, load solely from Layouts/custom-screens.json (no localStorage).
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    void loadCustomScreensFromDisk().then((diskScreens) => {
      if (!active) return;
      if (diskScreens !== null) {
        setScreens((current) => (current.length > 0 ? current : diskScreens));
        setDiskState("loaded");
      } else {
        setDiskState("missing");
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Seed default custom screens once on fresh install when no stored document exists.
  useEffect(() => {
    if (diskState !== "missing" || !defaultNames || seededRef.current) return;
    if (!isTauriRuntime() && hasStoredCustomScreensInLocalStorage()) return;
    seededRef.current = true;
    const seeded = buildDefaultCustomScreens(defaultNames);
    if (isTauriRuntime()) {
      void saveCustomScreensToDisk(seeded);
    } else {
      saveCustomScreensToLocalStorage(seeded);
    }
    setScreens((current) => (current.length > 0 ? current : seeded));
  }, [defaultNames, diskState]);

  const commit = useCallback((updater: (prev: CustomScreenDef[]) => CustomScreenDef[]) => {
    setScreens((prev) => {
      const next = updater(prev);
      if (isTauriRuntime()) {
        void saveCustomScreensToDisk(next);
      } else {
        saveCustomScreensToLocalStorage(next);
      }
      return next;
    });
  }, []);

  const addScreen = useCallback(
    (name: string, template: ScreenTemplateId = "blank"): CustomScreenDef => {
      const created = createCustomScreen(name, template);
      commit((prev) => [...prev, created]);
      return created;
    },
    [commit],
  );

  const renameScreen = useCallback(
    (screenId: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const now = new Date().toISOString();
      commit((prev) =>
        prev.map((screen) =>
          screen.id === screenId ? { ...screen, name: trimmed, updatedAt: now } : screen,
        ),
      );
    },
    [commit],
  );

  const duplicateScreen = useCallback(
    (screenId: string, copySuffix: string): CustomScreenDef | null => {
      let created: CustomScreenDef | null = null;
      const now = new Date().toISOString();
      commit((prev) => {
        const source = prev.find((s) => s.id === screenId);
        if (!source) return prev;
        const copy: CustomScreenDef = {
          id: generateId("screen"),
          name: `${source.name} ${copySuffix}`.trim(),
          widgets: source.widgets.map((widget) => ({
            ...widget,
            id: generateId("w"),
            config: { ...widget.config },
          })) as AnyWidgetInstance[],
          createdAt: now,
          updatedAt: now,
        };
        created = copy;
        return [...prev, copy];
      });
      return created;
    },
    [commit],
  );

  const deleteScreen = useCallback(
    (screenId: string) => {
      commit((prev) => prev.filter((screen) => screen.id !== screenId));
    },
    [commit],
  );

  const addWidget = useCallback(
    (screenId: string, widget: AnyWidgetInstance) => {
      const now = new Date().toISOString();
      commit((prev) =>
        prev.map((screen) =>
          screen.id === screenId
            ? { ...screen, widgets: [...screen.widgets, widget], updatedAt: now }
            : screen,
        ),
      );
    },
    [commit],
  );

  const updateWidget = useCallback(
    (
      screenId: string,
      widgetId: string,
      updater: (current: AnyWidgetInstance) => AnyWidgetInstance,
    ) => {
      const now = new Date().toISOString();
      commit((prev) =>
        prev.map((screen) =>
          screen.id === screenId
            ? {
                ...screen,
                widgets: screen.widgets.map((widget) =>
                  widget.id === widgetId ? updater(widget) : widget,
                ),
                updatedAt: now,
              }
            : screen,
        ),
      );
    },
    [commit],
  );

  const setWidgetSpan = useCallback(
    (screenId: string, widgetId: string, span: WidgetSpan) => {
      updateWidget(screenId, widgetId, (widget) => ({ ...widget, span }));
    },
    [updateWidget],
  );

  const setWidgetHeight = useCallback(
    (screenId: string, widgetId: string, height: number | undefined) => {
      updateWidget(screenId, widgetId, (widget) => {
        const next = { ...widget };
        if (height === undefined) {
          delete next.height;
        } else {
          next.height = height;
        }
        return next;
      });
    },
    [updateWidget],
  );

  const removeWidget = useCallback(
    (screenId: string, widgetId: string) => {
      const now = new Date().toISOString();
      commit((prev) =>
        prev.map((screen) =>
          screen.id === screenId
            ? {
                ...screen,
                widgets: screen.widgets.filter((widget) => widget.id !== widgetId),
                updatedAt: now,
              }
            : screen,
        ),
      );
    },
    [commit],
  );

  const reorderWidgets = useCallback(
    (screenId: string, fromIndex: number, toIndex: number) => {
      const now = new Date().toISOString();
      commit((prev) =>
        prev.map((screen) =>
          screen.id === screenId
            ? {
                ...screen,
                widgets: reorderItems(screen.widgets, fromIndex, toIndex),
                updatedAt: now,
              }
            : screen,
        ),
      );
    },
    [commit],
  );

  const reorderScreens = useCallback(
    (fromIndex: number, toIndex: number) => {
      commit((prev) => reorderItems(prev, fromIndex, toIndex));
    },
    [commit],
  );

  return {
    screens,
    addScreen,
    renameScreen,
    duplicateScreen,
    deleteScreen,
    addWidget,
    updateWidget,
    setWidgetSpan,
    setWidgetHeight,
    removeWidget,
    reorderWidgets,
    reorderScreens,
  };
}
