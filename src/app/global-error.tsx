"use client";

import { useEffect } from "react";
import Link from "next/link";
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
            --ge-bg: #f8fafc;
            --ge-fg: #1e293b;
            --ge-card: #ffffff;
            --ge-border: #d1d5db;
            --ge-muted: #475569;
            --ge-text-muted: #475569;
            --ge-primary: #3B49DF;
            --ge-primary-hover: #2F3CC4;
            --ge-primary-fg: #ffffff;
            --ge-sec-bg: #ffffff;
            --ge-sec-hover: #f1f5f9;
            --ge-sec-border: #8592a6;
            --ge-error: #dc2626;
            --ge-error-bg: #fef2f2;
            --ge-error-border: #fecaca;
            --ge-shadow: 0 6px 24px -12px rgba(15, 23, 42, 0.10);
          }

          @media (prefers-color-scheme: dark) {
            :root:not(.light) {
              color-scheme: dark;
              --ge-bg: #0f172a;
              --ge-fg: #f1f5f9;
              --ge-card: #1e293b;
              --ge-border: #334155;
              --ge-muted: #cbd5e1;
              --ge-text-muted: #94a3b8;
              --ge-primary: #818cf8;
              --ge-primary-hover: #a5b4fc;
              --ge-primary-fg: #0f172a;
              --ge-sec-bg: #1e293b;
              --ge-sec-hover: #334155;
              --ge-sec-border: #7c8ba1;
              --ge-error: #f87171;
              --ge-error-bg: rgba(248, 113, 113, 0.13);
              --ge-error-border: rgba(248, 113, 113, 0.30);
              --ge-shadow: 0 10px 28px -14px rgba(2, 6, 23, 0.45);
            }
          }

          html.dark {
            color-scheme: dark;
            --ge-bg: #0f172a;
            --ge-fg: #f1f5f9;
            --ge-card: #1e293b;
            --ge-border: #334155;
            --ge-muted: #cbd5e1;
            --ge-text-muted: #94a3b8;
            --ge-primary: #818cf8;
            --ge-primary-hover: #a5b4fc;
            --ge-primary-fg: #0f172a;
            --ge-sec-bg: #1e293b;
            --ge-sec-hover: #334155;
            --ge-sec-border: #7c8ba1;
            --ge-error: #f87171;
            --ge-error-bg: rgba(248, 113, 113, 0.13);
            --ge-error-border: rgba(248, 113, 113, 0.30);
            --ge-shadow: 0 10px 28px -14px rgba(2, 6, 23, 0.45);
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
            borderRadius: "1rem",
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
              Try again
            </button>

            <Link
              href="/"
              className="ge-btn-secondary"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                textDecoration: "none",
                padding: "0.625rem 1.125rem",
                fontSize: "0.875rem",
                fontWeight: 500,
                borderRadius: "0.625rem",
                cursor: "pointer",
              }}
            >
              Go home
            </Link>
          </div>
        </div>
      </body>
    </html>
  );
}
