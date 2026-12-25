// SPDX-License-Identifier: AGPL-3.0-or-later
import { createContext, useContext } from "react";
import type { SupportedLocale, TFunction } from "@stadion-engine/i18n";

export interface LocaleContextValue {
  ready: boolean;
  locale: SupportedLocale;
  t: TFunction;
  setLocale: (locale: string) => Promise<void>;
  locales: readonly SupportedLocale[];
  displayName: (locale: SupportedLocale) => string;
}

export const LocaleContext = createContext<LocaleContextValue | null>(null);

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error("useLocale must be used within LocaleProvider");
  }
  return ctx;
}
