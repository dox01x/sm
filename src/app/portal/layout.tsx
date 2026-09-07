import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Student & Guardian Portal",
  description: "Official portal for academic examination results, attendance records, and tuition fee receipts.",
};

export default function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background text-foreground antialiased selection:bg-primary/20 selection:text-primary">
      {children}
    </div>
  );
}
