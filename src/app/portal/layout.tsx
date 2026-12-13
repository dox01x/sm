import type { Metadata } from "next";
import { MotionProvider } from "@/components/motion";
import { landingDisplay } from "@/components/landing/landing-fonts";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Student & Guardian Portal",
  description: "Official portal for academic examination results, attendance records, and tuition fee receipts.",
  robots: { index: false, follow: false },
};

export default function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <MotionProvider>
      <div
        className={`${landingDisplay.variable} min-h-dvh bg-background text-foreground antialiased selection:bg-[var(--primary-soft)] selection:text-foreground dark:selection:bg-primary/35 dark:selection:text-foreground`}
      >
        {children}
      </div>
    </MotionProvider>
  );
}
