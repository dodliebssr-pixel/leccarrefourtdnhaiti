import { useEffect } from "react";
import { useLocation } from "@tanstack/react-router";
import { touchAnalyticsSession, trackAnalyticsPageView } from "@/lib/api/analytics.functions";

const visitorStorageKey = "lecarrefour.analytics.visitor";
const sessionStorageKey = "lecarrefour.analytics.session";
const lastViewStorageKey = "lecarrefour.analytics.last-view";
let fallbackIds: { visitorId: string; sessionId: string } | undefined;

function createIds() {
  return { visitorId: crypto.randomUUID(), sessionId: crypto.randomUUID() };
}

function getIds() {
  const now = Date.now();
  let visitorId: string;
  try {
    const saved = localStorage.getItem(visitorStorageKey);
    const parsed: unknown = saved ? JSON.parse(saved) : null;
    if (
      parsed &&
      typeof parsed === "object" &&
      "id" in parsed &&
      typeof parsed.id === "string" &&
      "expiresAt" in parsed &&
      typeof parsed.expiresAt === "number" &&
      parsed.expiresAt > now
    ) {
      visitorId = parsed.id;
    } else {
      visitorId = crypto.randomUUID();
      localStorage.setItem(
        visitorStorageKey,
        JSON.stringify({ id: visitorId, expiresAt: now + 365 * 86400000 }),
      );
    }
    let sessionId = sessionStorage.getItem(sessionStorageKey);
    if (!sessionId) {
      sessionId = crypto.randomUUID();
      sessionStorage.setItem(sessionStorageKey, sessionId);
    }
    return { visitorId, sessionId };
  } catch {
    fallbackIds ??= createIds();
    return fallbackIds;
  }
}

function getDeviceType(userAgent: string) {
  if (/ipad|tablet|playbook|silk/i.test(userAgent)) return "tablet";
  if (/mobile|iphone|ipod|android/i.test(userAgent)) return "mobile";
  return "desktop";
}

function getBrowser(userAgent: string) {
  if (/edg\//i.test(userAgent)) return "Edge";
  if (/opr\//i.test(userAgent)) return "Opera";
  if (/firefox\//i.test(userAgent)) return "Firefox";
  if (/chrome\//i.test(userAgent) && !/chromium/i.test(userAgent)) return "Chrome";
  if (/safari\//i.test(userAgent) && !/chrome\//i.test(userAgent)) return "Safari";
  return "Autre";
}

function getOperatingSystem(userAgent: string) {
  if (/windows/i.test(userAgent)) return "Windows";
  if (/android/i.test(userAgent)) return "Android";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "iOS";
  if (/mac os/i.test(userAgent)) return "macOS";
  if (/linux/i.test(userAgent)) return "Linux";
  return "Autre";
}

function getTrafficSource() {
  const params = new URLSearchParams(window.location.search);
  const source = `${params.get("utm_source") ?? ""} ${document.referrer}`.toLowerCase();
  if (/google|bing|yahoo|duckduckgo/.test(source)) return "Google";
  if (/facebook|fb\.com|instagram/.test(source)) return "Facebook";
  if (/whatsapp/.test(source)) return "WhatsApp";
  if (/tiktok/.test(source)) return "TikTok";
  return document.referrer ? "Autres" : "Direct";
}

export function SiteAnalytics() {
  const pathname = useLocation({ select: (location) => location.pathname });

  useEffect(() => {
    if (pathname.startsWith("/admin")) return;
    const { visitorId, sessionId } = getIds();
    const now = Date.now();
    let previous = now;
    try {
      previous = Number(sessionStorage.getItem(lastViewStorageKey)) || now;
      sessionStorage.setItem(lastViewStorageKey, String(now));
    } catch {
      // Session storage is optional; the visit can still be counted.
    }
    const elapsedSeconds = Math.min(60, Math.max(0, Math.floor((now - previous) / 1000)));
    const userAgent = navigator.userAgent;

    void trackAnalyticsPageView({
      data: {
        visitorId,
        sessionId,
        path: pathname,
        deviceType: getDeviceType(userAgent),
        browser: getBrowser(userAgent),
        operatingSystem: getOperatingSystem(userAgent),
        trafficSource: getTrafficSource(),
        elapsedSeconds,
      },
    }).catch((error: unknown) => {
      console.warn("[Analytics] La visite anonyme n’a pas pu être enregistrée.", error);
    });
  }, [pathname]);

  useEffect(() => {
    if (pathname.startsWith("/admin")) return;
    const interval = window.setInterval(() => {
      const { visitorId, sessionId } = getIds();
      void touchAnalyticsSession({ data: { visitorId, sessionId } }).catch((error: unknown) => {
        console.warn("[Analytics] La session anonyme n’a pas pu être actualisée.", error);
      });
    }, 30000);
    return () => window.clearInterval(interval);
  }, [pathname]);

  return null;
}
