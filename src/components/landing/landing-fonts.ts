import { Young_Serif } from "next/font/google";

/** Display face for the public landing page only. Body copy keeps Google Sans. */
export const landingDisplay = Young_Serif({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-landing-display",
  display: "swap",
});
