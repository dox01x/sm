import {
  DM_Sans,
  Geist,
  IBM_Plex_Sans,
  Inter,
  Lora,
  Manrope,
  Merriweather,
  Playfair_Display,
  Plus_Jakarta_Sans,
  Source_Sans_3,
} from "next/font/google";

const interFont = Inter({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-preset-inter",
  display: "swap",
  preload: false,
});

const plusJakartaFont = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-preset-plus-jakarta",
  display: "swap",
  preload: false,
});

const dmSansFont = DM_Sans({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-preset-dm-sans",
  display: "swap",
  preload: false,
});

const ibmPlexSansFont = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-preset-ibm-plex",
  display: "swap",
  preload: false,
});

const sourceSans3Font = Source_Sans_3({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-preset-source-sans",
  display: "swap",
  preload: false,
});

const geistFont = Geist({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-preset-geist",
  display: "swap",
  preload: false,
});

const manropeFont = Manrope({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-preset-manrope",
  display: "swap",
  preload: false,
});

const loraFont = Lora({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-preset-lora",
  display: "swap",
  preload: false,
});

const merriweatherFont = Merriweather({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-preset-merriweather",
  display: "swap",
  preload: false,
});

const playfairDisplayFont = Playfair_Display({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-preset-playfair",
  display: "swap",
  preload: false,
});

export const APPEARANCE_FONT_VARIABLES = [
  interFont.variable,
  plusJakartaFont.variable,
  dmSansFont.variable,
  ibmPlexSansFont.variable,
  sourceSans3Font.variable,
  geistFont.variable,
  manropeFont.variable,
  loraFont.variable,
  merriweatherFont.variable,
  playfairDisplayFont.variable,
].join(" ");
