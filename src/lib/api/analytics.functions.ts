import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getRequest } from "@tanstack/react-start/server";
import { requireAdminAuth } from "@/integrations/supabase/auth-middleware";
import { getMysqlPool } from "@/lib/mysql.server";
import type { RowDataPacket } from "mysql2";

const trackPageViewSchema = z.object({
  visitorId: z.string().uuid(),
  sessionId: z.string().uuid(),
  path: z
    .string()
    .startsWith("/")
    .max(2048)
    .refine((path) => !path.startsWith("/admin"), "Les pages administrateur ne sont pas suivies."),
  deviceType: z.enum(["mobile", "desktop", "tablet"]),
  browser: z.string().max(80),
  operatingSystem: z.string().max(80),
  trafficSource: z.enum(["Google", "Facebook", "WhatsApp", "TikTok", "Direct", "Autres"]),
  elapsedSeconds: z.number().int().min(0).max(60),
});

const touchSessionSchema = z.object({
  visitorId: z.string().uuid(),
  sessionId: z.string().uuid(),
});

const analyticsRangeSchema = z
  .object({
    from: z.string().datetime(),
    to: z.string().datetime(),
  })
  .refine(({ from, to }) => {
    const duration = Date.parse(to) - Date.parse(from);
    return duration > 0 && duration <= 31 * 86400000;
  }, "La période doit être comprise entre 0 et 31 jours.");

function readGeoHeader(headers: Headers, names: string[]) {
  for (const name of names) {
    const value = headers.get(name);
    if (!value) continue;
    try {
      return decodeURIComponent(value).trim().slice(0, 100) || null;
    } catch {
      return value.trim().slice(0, 100) || null;
    }
  }
  return null;
}

function toMysqlUtc(date: string) {
  return new Date(date).toISOString().slice(0, 23).replace("T", " ");
}

export const trackAnalyticsPageView = createServerFn({ method: "POST" })
  .validator(trackPageViewSchema)
  .handler(async ({ data }) => {
    const request = getRequest();
    const country = readGeoHeader(request.headers, ["cf-ipcountry", "x-vercel-ip-country"]);
    const city = readGeoHeader(request.headers, ["cf-ipcity", "x-vercel-ip-city"]);
    const connection = await getMysqlPool().getConnection();

    try {
      await connection.beginTransaction();
      await connection.execute(
        `INSERT INTO analytics_visitors (visitor_id, first_seen_at, last_seen_at)
         VALUES (?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))
         ON DUPLICATE KEY UPDATE last_seen_at = UTC_TIMESTAMP(3)`,
        [data.visitorId],
      );
      await connection.execute(
        `INSERT INTO analytics_sessions (
           session_id, visitor_id, started_at, last_seen_at, duration_seconds,
           device_type, browser, operating_system, country, city, traffic_source
         ) VALUES (?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 0, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           duration_seconds = IF(
             visitor_id = VALUES(visitor_id),
             LEAST(86400, duration_seconds + IF(
               last_seen_at <= UTC_TIMESTAMP(3) - INTERVAL 20 SECOND,
               LEAST(GREATEST(?, 0), 60),
               0
             )),
             duration_seconds
           ),
           last_seen_at = IF(visitor_id = VALUES(visitor_id), UTC_TIMESTAMP(3), last_seen_at)`,
        [
          data.sessionId,
          data.visitorId,
          data.deviceType,
          data.browser,
          data.operatingSystem,
          country,
          city,
          data.trafficSource,
          data.elapsedSeconds,
        ],
      );
      await connection.execute(
        `INSERT INTO analytics_page_views (session_id, path, viewed_at)
         SELECT session_id, ?, UTC_TIMESTAMP(3) FROM analytics_sessions
         WHERE session_id = ? AND visitor_id = ?`,
        [data.path, data.sessionId, data.visitorId],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  });

export const touchAnalyticsSession = createServerFn({ method: "POST" })
  .validator(touchSessionSchema)
  .handler(async ({ data }) => {
    const connection = await getMysqlPool().getConnection();
    try {
      const [result] = await connection.execute(
        `UPDATE analytics_sessions
         SET last_seen_at = UTC_TIMESTAMP(3),
             duration_seconds = LEAST(86400, duration_seconds + 30)
         WHERE session_id = ? AND visitor_id = ?
           AND last_seen_at <= UTC_TIMESTAMP(3) - INTERVAL 20 SECOND`,
        [data.sessionId, data.visitorId],
      );
      if ("affectedRows" in result && result.affectedRows > 0) {
        await connection.execute(
          "UPDATE analytics_visitors SET last_seen_at = UTC_TIMESTAMP(3) WHERE visitor_id = ?",
          [data.visitorId],
        );
      }
    } finally {
      connection.release();
    }
  });

export const getAnalyticsDashboard = createServerFn({ method: "GET" })
  .middleware([requireAdminAuth])
  .validator(analyticsRangeSchema)
  .handler(async ({ data }) => {
    const pool = getMysqlPool();
    const from = toMysqlUtc(data.from);
    const to = toMysqlUtc(data.to);

    type SummaryRow = RowDataPacket & {
      visitors: number;
      pageViews: number;
      activeVisitors: number;
      averageDurationSeconds: number | null;
      newVisitors: number;
      returningVisitors: number;
    };
    type CountRow = RowDataPacket & { name: string; visitors: number };
    type DailyRow = RowDataPacket & { date: string; visitors?: number; pageViews?: number };
    type PageRow = RowDataPacket & { path: string; views: number };

    const [summaryRows] = await pool.execute<SummaryRow[]>(
      `SELECT
         (SELECT COUNT(DISTINCT visitor_id) FROM analytics_sessions WHERE started_at >= ? AND started_at < ?) AS visitors,
         (SELECT COUNT(*) FROM analytics_page_views WHERE viewed_at >= ? AND viewed_at < ?) AS pageViews,
         (SELECT COUNT(DISTINCT visitor_id) FROM analytics_sessions WHERE last_seen_at >= UTC_TIMESTAMP(3) - INTERVAL 5 MINUTE) AS activeVisitors,
         (SELECT ROUND(AVG(duration_seconds)) FROM analytics_sessions WHERE started_at >= ? AND started_at < ?) AS averageDurationSeconds,
         (SELECT COUNT(*) FROM analytics_visitors WHERE first_seen_at >= ? AND first_seen_at < ?) AS newVisitors,
         (SELECT COUNT(DISTINCT s.visitor_id)
          FROM analytics_sessions s
          JOIN analytics_visitors v ON v.visitor_id = s.visitor_id
          WHERE s.started_at >= ? AND s.started_at < ? AND v.first_seen_at < ?) AS returningVisitors`,
      [from, to, from, to, from, to, from, to, from, to, from],
    );
    const [visitorDaily] = await pool.execute<DailyRow[]>(
      `SELECT DATE_FORMAT(started_at, '%Y-%m-%d') AS date,
              COUNT(DISTINCT visitor_id) AS visitors
       FROM analytics_sessions WHERE started_at >= ? AND started_at < ?
       GROUP BY DATE(started_at)`,
      [from, to],
    );
    const [viewDaily] = await pool.execute<DailyRow[]>(
      `SELECT DATE_FORMAT(viewed_at, '%Y-%m-%d') AS date, COUNT(*) AS pageViews
       FROM analytics_page_views WHERE viewed_at >= ? AND viewed_at < ?
       GROUP BY DATE(viewed_at)`,
      [from, to],
    );
    const [topPages] = await pool.execute<PageRow[]>(
      `SELECT path, COUNT(*) AS views FROM analytics_page_views
       WHERE viewed_at >= ? AND viewed_at < ? GROUP BY path
       ORDER BY views DESC LIMIT 10`,
      [from, to],
    );
    const [countries] = await pool.execute<CountRow[]>(
      `SELECT COALESCE(country, 'Non renseigné') AS name, COUNT(DISTINCT visitor_id) AS visitors
       FROM analytics_sessions WHERE started_at >= ? AND started_at < ?
       GROUP BY country ORDER BY visitors DESC LIMIT 10`,
      [from, to],
    );
    const [cities] = await pool.execute<CountRow[]>(
      `SELECT city AS name, COUNT(DISTINCT visitor_id) AS visitors
       FROM analytics_sessions WHERE started_at >= ? AND started_at < ? AND city IS NOT NULL
       GROUP BY city ORDER BY visitors DESC LIMIT 10`,
      [from, to],
    );
    const [devices] = await pool.execute<CountRow[]>(
      `SELECT device_type AS name, COUNT(DISTINCT visitor_id) AS visitors
       FROM analytics_sessions WHERE started_at >= ? AND started_at < ?
       GROUP BY device_type ORDER BY visitors DESC`,
      [from, to],
    );
    const [browsers] = await pool.execute<CountRow[]>(
      `SELECT browser AS name, COUNT(DISTINCT visitor_id) AS visitors
       FROM analytics_sessions WHERE started_at >= ? AND started_at < ?
       GROUP BY browser ORDER BY visitors DESC LIMIT 8`,
      [from, to],
    );
    const [operatingSystems] = await pool.execute<CountRow[]>(
      `SELECT operating_system AS name, COUNT(DISTINCT visitor_id) AS visitors
       FROM analytics_sessions WHERE started_at >= ? AND started_at < ?
       GROUP BY operating_system ORDER BY visitors DESC LIMIT 8`,
      [from, to],
    );
    const [sources] = await pool.execute<CountRow[]>(
      `SELECT traffic_source AS name, COUNT(DISTINCT visitor_id) AS visitors
       FROM analytics_sessions WHERE started_at >= ? AND started_at < ?
       GROUP BY traffic_source ORDER BY visitors DESC`,
      [from, to],
    );

    const days = new Map<string, { date: string; visitors: number; pageViews: number }>();
    for (const row of visitorDaily) {
      days.set(row.date, { date: row.date, visitors: Number(row.visitors ?? 0), pageViews: 0 });
    }
    for (const row of viewDaily) {
      const day = days.get(row.date) ?? { date: row.date, visitors: 0, pageViews: 0 };
      day.pageViews = Number(row.pageViews ?? 0);
      days.set(row.date, day);
    }

    const summary = summaryRows[0];
    return {
      summary: {
        visitors: Number(summary?.visitors ?? 0),
        pageViews: Number(summary?.pageViews ?? 0),
        activeVisitors: Number(summary?.activeVisitors ?? 0),
        averageDurationSeconds: Number(summary?.averageDurationSeconds ?? 0),
        newVisitors: Number(summary?.newVisitors ?? 0),
        returningVisitors: Number(summary?.returningVisitors ?? 0),
      },
      daily: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
      topPages: topPages.map((row) => ({ path: row.path, views: Number(row.views) })),
      countries: countries.map((row) => ({ name: row.name, visitors: Number(row.visitors) })),
      cities: cities.map((row) => ({ name: row.name, visitors: Number(row.visitors) })),
      devices: devices.map((row) => ({ name: row.name, visitors: Number(row.visitors) })),
      browsers: browsers.map((row) => ({ name: row.name, visitors: Number(row.visitors) })),
      operatingSystems: operatingSystems.map((row) => ({
        name: row.name,
        visitors: Number(row.visitors),
      })),
      sources: sources.map((row) => ({ name: row.name, visitors: Number(row.visitors) })),
    };
  });
