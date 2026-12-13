import { MotionProvider } from "@/components/motion";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <MotionProvider>{children}</MotionProvider>;
}
