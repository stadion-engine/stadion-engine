// SPDX-License-Identifier: AGPL-3.0-or-later

/** True in Vite/Tauri dev; false in packaged production builds. */
export const isDevBuild = import.meta.env.DEV;
