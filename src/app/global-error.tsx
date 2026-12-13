"use client";

import { useEffect } from "react";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Critical application error:", error);
    try {
      const savedTheme = window.localStorage.getItem("theme");
      const root = document.documentElement;
      if (savedTheme === "dark") {
        root.classList.add("dark");
        root.classList.remove("light");
      } else if (savedTheme === "light") {
        root.classList.add("light");
        root.classList.remove("dark");
      }
    } catch {
      // Ignore storage access failures in restricted environments
    }
  }, [error]);

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <title>{`Application Error — ${INSTITUTION_DEFAULTS.name}`}</title>
        <style>{`
          :root {
            color-scheme: light;
            --ge-bg: #F9F9F8;
            --ge-fg: #141416;
            --ge-card: #FFFFFF;
            --ge-border: #E2E2DE;
            --ge-muted: #5C5E66;
            --ge-text-muted: #686B74;
            --ge-primary: #1255B0;
            --ge-primary-hover: #0E4491;
            --ge-primary-fg: #FFFFFF;
            --ge-sec-bg: #FFFFFF;
            --ge-sec-hover: #F2F2F0;
            --ge-sec-border: #8A8984;
            --ge-error: #C83232;
            --ge-error-bg: #FEF2F2;
            --ge-error-border: #F8C9C9;
            --ge-shadow: 0 1px 2px rgba(20, 20, 22, 0.03), 0 4px 12px -6px rgba(20, 20, 22, 0.04);
          }

          @media (prefers-color-scheme: dark) {
            :root:not(.light) {
              color-scheme: dark;
              --ge-bg: #111214;
              --ge-fg: #EDEDEF;
              --ge-card: #18191D;
              --ge-border: #2F323B;
              --ge-muted: #9A9CA6;
              --ge-text-muted: #8E919C;
              --ge-primary: #62A4FF;
              --ge-primary-hover: #7DB6FF;
              --ge-primary-fg: #0F1014;
              --ge-sec-bg: #202227;
              --ge-sec-hover: #2A2D34;
              --ge-sec-border: #67696E;
              --ge-error: #F87171;
              --ge-error-bg: rgba(248, 113, 113, 0.13);
              --ge-error-border: rgba(248, 113, 113, 0.30);
              --ge-shadow: 0 1px 0 rgba(255, 255, 255, 0.03) inset, 0 1px 2px rgba(0, 0, 0, 0.25);
            }
          }

          html.dark {
            color-scheme: dark;
            --ge-bg: #111214;
            --ge-fg: #EDEDEF;
            --ge-card: #18191D;
            --ge-border: #2F323B;
            --ge-muted: #9A9CA6;
            --ge-text-muted: #8E919C;
            --ge-primary: #62A4FF;
            --ge-primary-hover: #7DB6FF;
            --ge-primary-fg: #0F1014;
            --ge-sec-bg: #202227;
            --ge-sec-hover: #2A2D34;
            --ge-sec-border: #67696E;
            --ge-error: #F87171;
            --ge-error-bg: rgba(248, 113, 113, 0.13);
            --ge-error-border: rgba(248, 113, 113, 0.30);
            --ge-shadow: 0 1px 0 rgba(255, 255, 255, 0.03) inset, 0 1px 2px rgba(0, 0, 0, 0.25);
          }

          .ge-btn-primary {
            background-color: var(--ge-primary);
            color: var(--ge-primary-fg);
            transition: background-color 150ms ease;
          }
          .ge-btn-primary:hover {
            background-color: var(--ge-primary-hover);
          }
          .ge-btn-secondary {
            background-color: var(--ge-sec-bg);
            color: var(--ge-fg);
            border: 1px solid var(--ge-sec-border);
            transition: background-color 150ms ease;
          }
          .ge-btn-secondary:hover {
            background-color: var(--ge-sec-hover);
          }
          .ge-btn-primary:focus-visible,
          .ge-btn-secondary:focus-visible {
            outline: 2px solid var(--ge-primary);
            outline-offset: 2px;
          }
        `}</style>
      </head>
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "1.5rem",
          backgroundColor: "var(--ge-bg)",
          color: "var(--ge-fg)",
          fontFamily:
            '"Google Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          fontWeight: 450,
          WebkitFontSmoothing: "antialiased",
        }}
      >
        <div
          role="alert"
          style={{
            maxWidth: "28rem",
            width: "100%",
            backgroundColor: "var(--ge-card)",
            border: "1px solid var(--ge-border)",
            borderRadius: "0.75rem",
            padding: "2rem",
            textAlign: "center",
            boxShadow: "var(--ge-shadow)",
          }}
        >
          <div
            aria-hidden="true"
            style={{
              width: "3rem",
              height: "3rem",
              margin: "0 auto 1.25rem",
              borderRadius: "0.5rem",
              backgroundColor: "var(--ge-error-bg)",
              border: "1px solid var(--ge-error-border)",
              color: "var(--ge-error)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "1.5rem",
              fontWeight: 450,
            }}
          >
            !
          </div>

          <h1
            style={{
              margin: "0 0 0.5rem",
              fontSize: "1.25rem",
              fontWeight: 500,
              fontVariationSettings: '"GRAD" 50',
              letterSpacing: "-0.025em",
              color: "var(--ge-fg)",
            }}
          >
            Application error
          </h1>

          <p
            style={{
              margin: "0 0 1.25rem",
              fontSize: "0.875rem",
              lineHeight: 1.6,
              color: "var(--ge-muted)",
            }}
          >
            A critical error interrupted the application. Please try reloading
            this view or return to the home page.
          </p>

          {error.digest && (
            <p
              style={{
                margin: "0 0 1.25rem",
                fontSize: "0.75rem",
                fontFamily:
                  '"Google Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
                fontVariantNumeric: "tabular-nums",
                color: "var(--ge-text-muted)",
              }}
            >
              Reference: {error.digest}
            </p>
          )}

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "0.75rem",
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              onClick={reset}
              className="ge-btn-primary"
              style={{
                padding: "0.625rem 1.125rem",
                fontSize: "0.875rem",
                fontWeight: 500,
                borderRadius: "0.625rem",
                border: "none",
                cursor: "pointer",
              }}
            >
              Try Again
            </button>

            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") {
                  window.location.assign("/");
                }
              }}
              className="ge-btn-secondary"
              style={{
                padding: "0.625rem 1.125rem",
                fontSize: "0.875rem",
                fontWeight: 500,
                borderRadius: "0.625rem",
                cursor: "pointer",
              }}
            >
              Go Home
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
