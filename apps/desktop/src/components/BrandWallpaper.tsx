// SPDX-License-Identifier: AGPL-3.0-or-later

export function BrandWallpaper({ className }: { className?: string }) {
  return (
    <picture className={className ?? "brand-wallpaper"}>
      <source srcSet="/brand/splash-limpo-4k.webp" media="(min-width: 2400px)" type="image/webp" />
      <img src="/brand/splash-limpo-1080.webp" alt="" draggable={false} />
    </picture>
  );
}
