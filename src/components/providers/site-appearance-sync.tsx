"use client";

import { useEffect } from "react";
import {
  normalizeSiteAppearance,
  type SiteAppearanceConfig,
} from "@/config/site-appearance";

const APPEARANCE_BROADCAST_CHANNEL = "sm_erp_site_appearance";
let previewLockActive = false;

export function setSiteAppearancePreviewActive(active: boolean): void {
  previewLockActive = active;
}

export function applySiteAppearanceToDom(config: SiteAppearanceConfig): void {
  if (typeof document === "undefined") return;
  const normalized = normalizeSiteAppearance(config);
  const root = document.documentElement;
  root.dataset.siteTheme = normalized.site_theme;
  root.dataset.siteFont = normalized.site_font;
  root.dataset.siteDisplayFont = normalized.site_display_font;
}

export function broadcastSiteAppearance(config: SiteAppearanceConfig): void {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return;
  }
  try {
    const channel = new BroadcastChannel(APPEARANCE_BROADCAST_CHANNEL);
    channel.postMessage({
      type: "site-appearance-updated",
      data: normalizeSiteAppearance(config),
    });
    channel.close();
  } catch {
    // Ignore BroadcastChannel errors in restricted contexts
  }
}

export function SiteAppearanceSync({
  initialAppearance,
}: {
  initialAppearance: SiteAppearanceConfig;
}) {
  const { site_theme, site_font, site_display_font } = initialAppearance;

  useEffect(() => {
    if (previewLockActive) return;
    applySiteAppearanceToDom({ site_theme, site_font, site_display_font });
  }, [site_theme, site_font, site_display_font]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(APPEARANCE_BROADCAST_CHANNEL);
        channel.onmessage = (
          event: MessageEvent<{ type?: string; data?: Partial<SiteAppearanceConfig> }>
        ) => {
          if (
            !previewLockActive &&
            event.data?.type === "site-appearance-updated" &&
            event.data.data
          ) {
            applySiteAppearanceToDom(normalizeSiteAppearance(event.data.data));
          }
        };
      } catch {
        channel = null;
      }
    }

    return () => {
      try {
        channel?.close();
      } catch {
        // Ignore close errors
      }
    };
  }, []);

  return null;
}
