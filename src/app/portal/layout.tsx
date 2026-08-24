import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Guardian & Student Portal | EduPulse Pro",
  description: "Official Student & Guardian Portal for examination results, attendance, and fee payment receipts.",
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
