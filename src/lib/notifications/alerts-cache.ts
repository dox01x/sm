import type { NotificationAlertItem } from "@/lib/dashboard/dashboard-service";

const ALERTS_CACHE_TTL_MS = 60_000;
const alertsCache = new Map<
  string,
  { alerts: NotificationAlertItem[]; expiresAt: number }
>();

export function getCachedNotificationAlerts(
  cacheKey: string
): NotificationAlertItem[] | null {
  const cached = alertsCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.alerts;
  }
  return null;
}

export function setCachedNotificationAlerts(
  cacheKey: string,
  alerts: NotificationAlertItem[]
): void {
  if (alertsCache.size > 200) {
    alertsCache.clear();
  }
  alertsCache.set(cacheKey, {
    alerts,
    expiresAt: Date.now() + ALERTS_CACHE_TTL_MS,
  });
}

export function invalidateNotificationAlertsCache(): void {
  alertsCache.clear();
}
