// SPDX-License-Identifier: AGPL-3.0-or-later
import { useLocale } from "../i18n/LocaleProvider";

export function PackOriginBadge({ custom }: { custom: boolean }) {
  const { t } = useLocale();
  return (
    <span className={`wb-origin-badge${custom ? " custom" : " builtin"}`}>
      {custom
        ? t("desktop.worldBuilder.packOrigin.customShort")
        : t("desktop.worldBuilder.packOrigin.builtinShort")}
    </span>
  );
}
