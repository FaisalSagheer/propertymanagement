/**
 * Renders one icon from the Solar set (480 Design, CC BY 4.0), served through
 * Iconify's `@iconify-icons/solar`. Each icon is imported by name so only the
 * ones the page uses end up in the bundle. Server-safe: no client JS.
 *
 * Credit line lives in the closing section of the landing page.
 */

export interface SolarIconData {
  body: string;
  width?: number;
  height?: number;
}

export function SolarIcon({
  icon,
  size = 24,
  className,
}: {
  icon: SolarIconData;
  size?: number;
  className?: string;
}) {
  const w = icon.width ?? 24;
  const h = icon.height ?? 24;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox={`0 0 ${w} ${h}`}
      width={size}
      height={size}
      className={className}
      dangerouslySetInnerHTML={{ __html: icon.body }}
    />
  );
}
