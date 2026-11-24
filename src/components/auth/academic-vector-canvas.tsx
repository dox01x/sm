"use client";

import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { GraduationCap } from "lucide-react";
import { cn } from "@/lib/utils";

const EASE_CALM = [0.22, 1, 0.36, 1] as const;

export interface AcademicVectorCanvasProps {
  variant?: "full" | "compact";
  institutionName?: string;
  institutionLogoUrl?: string | null;
  establishedYear?: string | null;
  motto?: string;
  className?: string;
}

function CrestMark({
  logoUrl,
  institutionName,
  size = "md",
}: {
  logoUrl?: string | null;
  institutionName: string;
  size?: "sm" | "md";
}) {
  const [failedLogoUrl, setFailedLogoUrl] = React.useState<string | null>(null);
  const trimmedUrl = logoUrl?.trim() || "";
  const showImage = Boolean(trimmedUrl.length > 0 && failedLogoUrl !== trimmedUrl);

  const boxClass = size === "sm" ? "size-9 rounded-lg" : "size-10 rounded-xl";

  return (
    <div
      className={cn(
        boxClass,
        "flex items-center justify-center shrink-0 border border-border bg-card text-primary shadow-xs overflow-hidden"
      )}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={trimmedUrl}
          alt={`${institutionName} crest`}
          onError={() => setFailedLogoUrl(trimmedUrl)}
          className="size-full object-contain p-1"
        />
      ) : (
        <GraduationCap
          className={size === "sm" ? "size-4.5" : "size-5"}
          strokeWidth={1.75}
          aria-hidden="true"
        />
      )}
    </div>
  );
}

/**
 * Calm architectural & geometric showcase adapting cleanly to both Light (Alabaster)
 * and Dark (Neutral Charcoal) themes using semantic CSS tokens.
 */
export function AcademicVectorCanvas({
  variant = "full",
  institutionName = "Institutional Portal",
  institutionLogoUrl,
  establishedYear,
  motto,
  className,
}: AcademicVectorCanvasProps) {
  const prefersReduced = useReducedMotion();

  const resolvedMotto =
    motto?.trim() || "Clarity and stewardship across every academic record.";

  const formattedEstablishedYear = React.useMemo(() => {
    const trimmed = establishedYear?.trim();
    if (!trimmed) return null;
    const stripped = trimmed.replace(/^est\.?\s*/i, "").trim();
    return stripped ? `Est. ${stripped}` : null;
  }, [establishedYear]);

  const drawTransition = (delay: number, duration = 1.2) =>
    prefersReduced
      ? { duration: 0 }
      : { duration, delay, ease: EASE_CALM };

  const fadeTransition = (delay: number, duration = 0.65) =>
    prefersReduced
      ? { duration: 0 }
      : { duration, delay, ease: EASE_CALM };

  if (variant === "compact") {
    return (
      <div
        className={cn(
          "relative w-full overflow-hidden bg-sidebar text-foreground border-b border-border",
          className
        )}
      >
        <svg
          viewBox="0 0 600 160"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full"
        >
          <defs>
            <pattern
              id="compact-hairline-grid"
              width="32"
              height="32"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 32 0 L 0 0 0 32"
                fill="none"
                stroke="var(--border)"
                strokeWidth="0.8"
              />
            </pattern>
          </defs>
          <rect width="600" height="160" fill="url(#compact-hairline-grid)" opacity="0.6" />
          <motion.circle
            cx="520"
            cy="80"
            r="64"
            stroke="var(--primary)"
            strokeOpacity="0.22"
            strokeWidth="1"
            initial={prefersReduced ? false : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={drawTransition(0.1, 1.0)}
          />
          <motion.circle
            cx="520"
            cy="80"
            r="40"
            stroke="var(--border-strong)"
            strokeWidth="1"
            initial={prefersReduced ? false : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={drawTransition(0.2, 1.0)}
          />
        </svg>

        <div className="relative z-10 flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <CrestMark
              logoUrl={institutionLogoUrl}
              institutionName={institutionName}
              size="sm"
            />
            <p
              data-heading="true"
              className="text-sm font-bold tracking-tight text-foreground truncate"
            >
              {institutionName}
            </p>
          </div>

          {formattedEstablishedYear && (
            <span className="shrink-0 rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-mono font-medium text-text-muted">
              {formattedEstablishedYear}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="Institutional showcase"
      className={cn(
        "relative flex h-full min-h-screen w-full flex-col justify-between overflow-hidden bg-sidebar text-foreground select-none border-r border-border",
        className
      )}
    >
      <svg
        viewBox="0 0 720 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 size-full"
      >
        <defs>
          <radialGradient id="auth-indigo-aura" cx="50%" cy="44%" r="55%">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.09" />
            <stop offset="65%" stopColor="var(--primary)" stopOpacity="0.02" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
          </radialGradient>
          <pattern
            id="auth-architectural-grid"
            width="48"
            height="48"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 48 0 L 0 0 0 48"
              fill="none"
              stroke="var(--border)"
              strokeOpacity="0.65"
              strokeWidth="0.75"
            />
          </pattern>
        </defs>

        <rect width="720" height="900" fill="url(#auth-architectural-grid)" />
        <rect width="720" height="900" fill="url(#auth-indigo-aura)" />

        {/* Coordinate hairlines */}
        <motion.line
          x1="360"
          y1="88"
          x2="360"
          y2="748"
          stroke="var(--border-strong)"
          strokeOpacity="0.65"
          strokeWidth="1"
          initial={prefersReduced ? false : { pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={drawTransition(0.05, 1.0)}
        />
        <motion.line
          x1="96"
          y1="420"
          x2="624"
          y2="420"
          stroke="var(--border-strong)"
          strokeOpacity="0.55"
          strokeWidth="1"
          initial={prefersReduced ? false : { pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={drawTransition(0.1, 1.0)}
        />

        {/* Nested Architectural Arches */}
        <motion.path
          d="M 164 700 L 164 400 A 196 196 0 0 1 556 400 L 556 700"
          stroke="var(--primary)"
          strokeOpacity="0.28"
          strokeWidth="1.2"
          initial={prefersReduced ? false : { pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={drawTransition(0.15, 1.35)}
        />
        <motion.path
          d="M 206 700 L 206 408 A 154 154 0 0 1 514 408 L 514 700"
          stroke="var(--border-strong)"
          strokeWidth="1"
          initial={prefersReduced ? false : { pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={drawTransition(0.25, 1.25)}
        />

        {/* Outer Orbital Ring */}
        <motion.circle
          cx="360"
          cy="420"
          r="212"
          stroke="var(--primary)"
          strokeOpacity="0.18"
          strokeWidth="1"
          initial={prefersReduced ? false : { pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={drawTransition(0.2, 1.4)}
        />

        <motion.g
          style={{ transformOrigin: "360px 420px" }}
          animate={
            prefersReduced
              ? undefined
              : {
                  rotate: [0, 6, 0, -5, 0],
                }
          }
          transition={
            prefersReduced
              ? undefined
              : {
                  duration: 28,
                  repeat: Infinity,
                  ease: "easeInOut",
                }
          }
        >
          <motion.circle
            cx="360"
            cy="420"
            r="164"
            stroke="var(--border-strong)"
            strokeWidth="1"
            strokeDasharray="4 8"
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={fadeTransition(0.3, 0.9)}
          />
          <circle cx="360" cy="256" r="3" fill="var(--primary)" fillOpacity="0.65" />
          <circle cx="524" cy="420" r="2.5" fill="var(--primary)" fillOpacity="0.5" />
          <circle cx="360" cy="584" r="2.5" fill="var(--border-strong)" />
          <circle cx="196" cy="420" r="3" fill="var(--primary)" fillOpacity="0.5" />
        </motion.g>

        {/* Central Scholarly Seal */}
        <motion.g
          animate={
            prefersReduced
              ? undefined
              : {
                  y: [0, -4, 0],
                }
          }
          transition={
            prefersReduced
              ? undefined
              : {
                  duration: 10,
                  repeat: Infinity,
                  ease: "easeInOut",
                }
          }
        >
          <motion.circle
            cx="360"
            cy="420"
            r="108"
            stroke="var(--primary)"
            strokeOpacity="0.3"
            strokeWidth="1.1"
            fill="var(--card)"
            fillOpacity="0.6"
            initial={prefersReduced ? false : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={drawTransition(0.3, 1.2)}
          />
          <motion.rect
            x="298"
            y="358"
            width="124"
            height="124"
            rx="16"
            stroke="var(--border-strong)"
            strokeWidth="1"
            initial={prefersReduced ? false : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={drawTransition(0.45, 1.0)}
          />
          <motion.path
            d="M 322 436 C 335 426, 349 426, 360 436 C 371 426, 385 426, 398 436 L 398 396 C 385 388, 371 388, 360 398 C 349 388, 335 388, 322 396 Z"
            stroke="var(--primary)"
            strokeOpacity="0.85"
            strokeWidth="1.5"
            strokeLinejoin="round"
            fill="var(--primary)"
            fillOpacity="0.08"
            initial={prefersReduced ? false : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={drawTransition(0.55, 1.1)}
          />
          <motion.line
            x1="360"
            y1="398"
            x2="360"
            y2="436"
            stroke="var(--primary)"
            strokeOpacity="0.7"
            strokeWidth="1.25"
            initial={prefersReduced ? false : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={drawTransition(0.7, 0.7)}
          />
        </motion.g>

        <g stroke="var(--border-strong)" strokeWidth="1">
          <path d="M 48 64 L 48 48 L 64 48" />
          <path d="M 656 48 L 672 48 L 672 64" />
          <path d="M 48 836 L 48 852 L 64 852" />
          <path d="M 656 852 L 672 852 L 672 836" />
        </g>
      </svg>

      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={fadeTransition(0.12, 0.5)}
        className="relative z-10 flex items-center justify-between gap-4 px-10 pt-10 xl:px-14 xl:pt-12"
      >
        <div className="flex items-center gap-3 min-w-0">
          <CrestMark
            logoUrl={institutionLogoUrl}
            institutionName={institutionName}
            size="md"
          />
          <p
            data-heading="true"
            className="text-[15px] font-bold tracking-tight text-foreground truncate"
          >
            {institutionName}
          </p>
        </div>

        {formattedEstablishedYear && (
          <span className="shrink-0 rounded-full border border-border bg-card px-3 py-1 text-xs font-mono font-medium text-text-muted shadow-xs">
            {formattedEstablishedYear}
          </span>
        )}
      </motion.div>

      <div className="relative z-10 flex-1" aria-hidden="true" />

      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={fadeTransition(0.25, 0.6)}
        className="relative z-10 px-10 pb-10 xl:px-14 xl:pb-12"
      >
        <p
          data-heading="true"
          className="max-w-md text-xl xl:text-2xl font-bold tracking-[-0.02em] leading-snug text-foreground"
        >
          {resolvedMotto}
        </p>
        <p className="mt-2 text-xs text-text-muted">
          Unified Administration · Guardian Portal · Public Verification
        </p>
      </motion.div>
    </aside>
  );
}
