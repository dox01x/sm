import { redirect } from "next/navigation";

export default function HomePage() {
  if (process.env.NODE_ENV !== "production" && process.env.AUTH_DISABLED === "true") {
    redirect("/dashboard");
  }
  redirect("/login");
}



