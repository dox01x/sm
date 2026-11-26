import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "School Management ERP",
    short_name: "School ERP",
    description:
      "Institutional ERP for academic examinations, marks tabulation, student records, attendance, payroll, and tuition finance.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#F9F9F8",
    theme_color: "#3B49DF",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icons/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/favicon.ico",
        sizes: "48x48",
        type: "image/x-icon",
      },
    ],
    shortcuts: [
      {
        name: "Dashboard",
        short_name: "Dashboard",
        url: "/dashboard",
      },
      {
        name: "Daily Attendance",
        short_name: "Attendance",
        url: "/attendance",
      },
      {
        name: "Marks Tabulation",
        short_name: "Marks",
        url: "/marks",
      },
      {
        name: "Guardian Portal",
        short_name: "Portal",
        url: "/portal",
      },
    ],
  };
}
