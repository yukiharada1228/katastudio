// The frame that shows the generated app inside the Studio (ADR-043 (4)): a separate document on another loopback
// origin, so the app's root theme, CSS and layer order never mix with the Studio's. The Studio passes nothing into
// it (no style, no script, no message here; the postMessage contract of design doc §29.4 is E18's).
import type { ReactNode } from "react";
import { checkPreviewUrl } from "./preview-url";

export interface PreviewFrameProps {
  /** The generated app's local address, e.g. http://127.0.0.1:5173/ */
  readonly src: string;
  readonly title: string;
  readonly className?: string;
  /** The Studio's origin (default: this document's). */
  readonly studioOrigin?: string;
}

export function PreviewFrame({ src, title, className, studioOrigin = window.location.origin }: PreviewFrameProps): ReactNode {
  const checked = checkPreviewUrl(src, studioOrigin);
  if (!checked.ok) {
    return (
      <p role="alert" className={className}>
        {`Preview not shown: ${checked.reason}.`}
      </p>
    );
  }
  return (
    <iframe
      src={checked.url}
      title={title}
      className={className}
      sandbox="allow-scripts allow-same-origin allow-forms"
      referrerPolicy="no-referrer"
    />
  );
}
