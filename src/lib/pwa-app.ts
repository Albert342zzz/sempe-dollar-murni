// The admin as an app on the phone's home screen. The demo gets its own name
// and icons, so the two can sit side by side without being mixed up. Which one
// it is depends on DEMO_MODE alone, so merging the demo into production never
// brings the demo icon along.

import type { MetadataRoute } from "next";

export function installedApp(demo: boolean) {
  return {
    name: demo ? "Sempe Demo" : "Sempe Admin",
    icons: demo ? "/pwa/demo" : "/pwa",
  };
}

export function appManifest(demo: boolean): MetadataRoute.Manifest {
  const { name, icons } = installedApp(demo);
  const shortcutIcons = [{ src: `${icons}/icon-192.png`, sizes: "192x192" }];
  return {
    name: demo ? "Sempe Dollar Murni — Demo" : "Sempe Dollar Murni — Admin",
    short_name: name,
    description: "Catat nota, absensi, piutang dan buku kas Sempe Dollar Murni.",
    // Keep the id: phones recognise an installed app by it.
    id: "/admin",
    start_url: "/admin",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fbf6ef",
    theme_color: "#3d2c1e",
    lang: "id",
    icons: [
      { src: `${icons}/icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `${icons}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `${icons}/maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Buat nota baru", short_name: "Nota baru", url: "/admin/sales?baru=1", icons: shortcutIcons },
      { name: "Catat pengeluaran", short_name: "Pengeluaran", url: "/admin/cashbook/new", icons: shortcutIcons },
      { name: "Absensi", url: "/admin/attendance", icons: shortcutIcons },
    ],
  };
}
