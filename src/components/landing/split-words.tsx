/**
 * A heading whose words can be revealed one by one.
 *
 * Accessibility: the heading carries the full sentence as its accessible name
 * (`aria-label`), and the per-word spans are `aria-hidden`, so a screen reader
 * hears the heading once, unbroken. Without JavaScript (or with reduced motion)
 * the words are simply visible: the hidden start state only exists under
 * `html.motion-ok`, which a script adds only when motion is allowed.
 *
 * Only plain text is split. Do not put links or meaningful inline markup in
 * here; give such text its own element instead.
 */

import type { ElementType } from "react";

type Segment = string | { text: string; className?: string };

export function SplitWords({
  as: Tag = "h2",
  segments,
  className,
  id,
}: {
  as?: ElementType;
  segments: Segment[];
  className?: string;
  id?: string;
}) {
  const parts = segments.map((s) => (typeof s === "string" ? { text: s } : s));
  const label = parts.map((p) => p.text).join(" ").replace(/\s+/g, " ").trim();
  const words = parts.flatMap((p, pi) =>
    p.text
      .split(/\s+/)
      .filter(Boolean)
      .map((w, wi) => ({ w, cls: (p as { className?: string }).className, k: `${pi}-${wi}` }))
  );

  return (
    <Tag id={id} aria-label={label} data-split className={className}>
      <span aria-hidden="true">
        {words.map(({ w, cls, k }, i) => (
          <span key={k}>
            <span className="sw-mask">
              <span className={`sw ${cls ?? ""}`}>{w}</span>
            </span>
            {i < words.length - 1 ? " " : null}
          </span>
        ))}
      </span>
    </Tag>
  );
}
