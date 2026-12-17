// SPDX-License-Identifier: AGPL-3.0-or-later

/** Sanitize a pack id into a safe folder name under Data Packs. */
export function sanitizePackFolderName(id: string): string {
  const trimmed = id.trim().toLowerCase();
  const cleaned = trimmed
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "");
  return cleaned.length > 0 ? cleaned : "pack";
}

/**
 * Picks a free folder name under Data Packs.
 * Prefer `id`, then `id-modelo`, then `id-modelo-2`, …
 */
export function allocatePackFolderName(
  packId: string,
  existingFolderNames: ReadonlySet<string>,
): string {
  const base = sanitizePackFolderName(packId);
  if (!existingFolderNames.has(base)) return base;
  const modelo = `${base}-modelo`;
  if (!existingFolderNames.has(modelo)) return modelo;
  let n = 2;
  while (existingFolderNames.has(`${modelo}-${n}`)) n += 1;
  return `${modelo}-${n}`;
}
