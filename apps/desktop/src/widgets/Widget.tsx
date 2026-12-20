// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CSSProperties, ReactNode } from "react";

export type WidgetState = "normal" | "loading" | "empty" | "error";

interface WidgetProps {
  id: string;
  title: string;
  state?: WidgetState;
  emptyMessage?: string;
  errorMessage?: string;
  loadingMessage?: string;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Keep the title for assistive tech while the screen draws its own heading. */
  hideHeader?: boolean;
}

/** Autocontained panel shell — screens compose widgets; widgets do not import screens. */
export function Widget({
  id,
  title,
  state = "normal",
  emptyMessage,
  errorMessage,
  loadingMessage,
  actions,
  children,
  className,
  style,
  hideHeader = false,
}: WidgetProps) {
  const classes = ["widget", className].filter(Boolean).join(" ");
  return (
    <section className={classes} style={style} data-widget-id={id} aria-label={title}>
      {hideHeader ? null : (
        <div className="widget-head">
          <h3 className="widget-title">{title}</h3>
          {actions}
        </div>
      )}
      <div className="widget-body">
        {state === "loading" ? <p className="muted">{loadingMessage ?? "…"}</p> : null}
        {state === "empty" ? <p className="empty">{emptyMessage ?? ""}</p> : null}
        {state === "error" ? (
          <p className="status error" role="alert">
            {errorMessage ?? ""}
          </p>
        ) : null}
        {state === "normal" ? children : null}
      </div>
    </section>
  );
}

interface WidgetGridProps {
  children: ReactNode;
  className?: string;
}

export function WidgetGrid({ children, className }: WidgetGridProps) {
  const classes = ["widget-grid", className].filter(Boolean).join(" ");
  return <div className={classes}>{children}</div>;
}
