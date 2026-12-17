import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Clock3,
  Eye,
  Globe2,
  LogOut,
  Monitor,
  Smartphone,
  Tablet,
  Users,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getAnalyticsDashboard } from "@/lib/api/analytics.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin/dashboard")({
  head: () => ({ meta: [{ title: "Statistiques · LeCarrefour" }] }),
  component: AdminDashboard,
});

type Period = "today" | "yesterday" | "7days" | "30days";
type CountRow = { name: string; visitors: number };
type AnalyticsData = {
  summary: {
    visitors: number;
    pageViews: number;
    activeVisitors: number;
    averageDurationSeconds: number;
    newVisitors: number;
    returningVisitors: number;
  };
  daily: { date: string; visitors: number; pageViews: number }[];
  topPages: { path: string; views: number }[];
  countries: CountRow[];
  cities: CountRow[];
  devices: CountRow[];
  browsers: CountRow[];
  operatingSystems: CountRow[];
  sources: CountRow[];
};

function getRange(period: Period) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (period === "today") return { from: today, to: tomorrow };
  if (period === "yesterday") return { from: new Date(today.getTime() - 86400000), to: today };
  const from = new Date(today);
  from.setDate(from.getDate() - (period === "7days" ? 6 : 29));
  return { from, to: tomorrow };
}

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes ? `${minutes} min ${remainder} s` : `${remainder} s`;
}

function AdminDashboard() {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<Period>("today");
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    void supabase.auth
      .getSession()
      .then(async ({ data: sessionData }) => {
        const session = sessionData.session;
        if (!session || session.user.app_metadata.role !== "admin") {
          await supabase.auth.signOut();
          if (active) void navigate({ to: "/admin/login", replace: true });
          return;
        }
        if (active) setIsAuthorized(true);
      })
      .catch(() => {
        if (active) void navigate({ to: "/admin/login", replace: true });
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  useEffect(() => {
    if (!isAuthorized) return;
    let active = true;
    const { from, to } = getRange(period);
    setLoadError("");
    void getAnalyticsDashboard({ data: { from: from.toISOString(), to: to.toISOString() } })
      .then((report) => {
        if (active) setData(report);
      })
      .catch(() => {
        if (active)
          setLoadError(
            "Les statistiques sont indisponibles. Vérifiez la connexion MySQL et les droits administrateur.",
          );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAuthorized, period]);

  async function signOut() {
    await supabase.auth.signOut();
    await navigate({ to: "/admin/login", replace: true });
  }

  const summary = data?.summary;
  const metrics = [
    {
      label: "Visiteurs",
      value: summary?.visitors ?? 0,
      icon: Users,
      note: `${summary?.newVisitors ?? 0} nouveaux`,
    },
    {
      label: "Pages vues",
      value: summary?.pageViews ?? 0,
      icon: Eye,
      note: `${summary?.returningVisitors ?? 0} récurrents`,
    },
    {
      label: "Actifs maintenant",
      value: summary?.activeVisitors ?? 0,
      icon: Activity,
      note: "Session récente · 5 min",
    },
    {
      label: "Durée moyenne",
      value: formatDuration(summary?.averageDurationSeconds ?? 0),
      icon: Clock3,
      note: "Par session",
    },
  ];

  if (!isAuthorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f3ef] text-sm text-charcoal-soft">
        Vérification de la session administrateur…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f3ef] text-charcoal">
      <header className="border-b border-charcoal/15 bg-charcoal text-ivory">
        <div className="mx-auto flex max-w-[90rem] flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <div>
            <p className="text-[0.62rem] uppercase tracking-[0.24em] text-gold">LeCarrefour</p>
            <h1 className="mt-1 font-serif text-2xl">Vue d’ensemble</h1>
          </div>
          <button
            onClick={signOut}
            className="inline-flex items-center gap-2 border border-ivory/30 px-4 py-2.5 text-xs uppercase tracking-[0.14em] transition-colors hover:border-gold hover:text-gold"
          >
            <LogOut size={15} aria-hidden="true" /> Déconnexion
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[90rem] px-5 py-8 sm:px-8 sm:py-10">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-[0.65rem] uppercase tracking-[0.2em] text-charcoal-soft">
              Trafic du site
            </p>
            <h2 className="mt-2 font-serif text-3xl sm:text-4xl">Statistiques</h2>
          </div>
          <div
            role="group"
            aria-label="Période"
            className="grid grid-cols-2 border border-charcoal/20 sm:flex"
          >
            {(
              [
                ["today", "Aujourd'hui"],
                ["yesterday", "Hier"],
                ["7days", "7 jours"],
                ["30days", "30 jours"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setPeriod(key)}
                aria-pressed={period === key}
                className={`min-h-10 border-r border-charcoal/15 px-3 text-xs transition-colors last:border-r-0 sm:px-4 ${period === key ? "bg-charcoal text-ivory" : "hover:bg-white"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loadError && (
          <p role="alert" className="mt-6 border-l-2 border-red-600 bg-white px-4 py-3 text-sm">
            {loadError}
          </p>
        )}
        {isLoading && (
          <p className="mt-8 text-sm text-charcoal-soft">
            Vérification de la session et chargement des données…
          </p>
        )}

        <section
          aria-label="Indicateurs"
          className="mt-7 grid gap-px border border-charcoal/10 bg-charcoal/10 sm:grid-cols-2 xl:grid-cols-4"
        >
          {metrics.map(({ label, value, icon: Icon, note }) => (
            <div key={label} className="min-h-36 bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs uppercase tracking-[0.13em] text-charcoal-soft">
                  {label}
                </span>
                <Icon size={17} className="text-[#a87836]" aria-hidden="true" />
              </div>
              <p className="mt-5 font-serif text-3xl tabular-nums">{value}</p>
              <p className="mt-2 text-xs text-charcoal-soft">{note}</p>
            </div>
          ))}
        </section>

        <section className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(18rem,1fr)]">
          <div className="border border-charcoal/10 bg-white p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-serif text-xl">Évolution du trafic</h3>
                <p className="mt-1 text-xs text-charcoal-soft">Visiteurs et pages vues par jour</p>
              </div>
              <div className="flex gap-4 text-[0.68rem] text-charcoal-soft">
                <span className="inline-flex items-center gap-2">
                  <i className="h-2 w-2 rounded-full bg-[#a87836]" />
                  Visiteurs
                </span>
                <span className="inline-flex items-center gap-2">
                  <i className="h-2 w-2 rounded-full bg-charcoal" />
                  Pages vues
                </span>
              </div>
            </div>
            <div className="mt-6 h-64 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={data?.daily ?? []}
                  margin={{ top: 8, right: 12, bottom: 0, left: -18 }}
                >
                  <CartesianGrid stroke="#e9e7e1" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(value: string) =>
                      new Date(value).toLocaleDateString("fr-FR", {
                        day: "2-digit",
                        month: "short",
                      })
                    }
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11, fill: "#77766f" }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11, fill: "#77766f" }}
                  />
                  <Tooltip
                    labelFormatter={(value) => new Date(String(value)).toLocaleDateString("fr-FR")}
                    contentStyle={{ borderRadius: 2, border: "1px solid #dedbd3", fontSize: 12 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="visitors"
                    name="Visiteurs"
                    stroke="#a87836"
                    strokeWidth={2.5}
                    dot={false}
                    activeDot={{ r: 4 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="pageViews"
                    name="Pages vues"
                    stroke="#343936"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <DataPanel title="Pages les plus visitées" icon={BarChart3}>
            {data?.topPages.length ? (
              data.topPages.map((page, index) => (
                <RankRow
                  key={page.path}
                  rank={index + 1}
                  label={page.path}
                  value={`${page.views} vues`}
                />
              ))
            ) : (
              <EmptyState loading={isLoading} />
            )}
          </DataPanel>
        </section>

        <section className="mt-6 grid gap-px border border-charcoal/10 bg-charcoal/10 md:grid-cols-2 xl:grid-cols-4">
          <DataPanel title="Visiteurs" icon={Globe2}>
            <Subheading>Par pays</Subheading>
            {data?.countries.length ? (
              data.countries.map((row) => (
                <SimpleRow key={row.name} label={row.name} value={row.visitors} />
              ))
            ) : (
              <EmptyState loading={isLoading} />
            )}
            {!!data?.cities.length && (
              <>
                <Subheading className="mt-5">Par ville</Subheading>
                {data.cities.slice(0, 5).map((row) => (
                  <SimpleRow key={row.name} label={row.name} value={row.visitors} />
                ))}
              </>
            )}
          </DataPanel>
          <DataPanel title="Appareils" icon={Smartphone}>
            {data?.devices.map((row) => (
              <IconRow
                key={row.name}
                label={deviceName(row.name)}
                value={row.visitors}
                icon={deviceIcon(row.name)}
              />
            ))}
            {!data?.devices.length && <EmptyState loading={isLoading} />}
          </DataPanel>
          <DataPanel title="Technologie" icon={Monitor}>
            <Subheading>Navigateurs</Subheading>
            {data?.browsers.map((row) => (
              <SimpleRow key={row.name} label={row.name} value={row.visitors} />
            ))}
            <Subheading className="mt-5">Systèmes</Subheading>
            {data?.operatingSystems.map((row) => (
              <SimpleRow key={row.name} label={row.name} value={row.visitors} />
            ))}
            {!data?.browsers.length && <EmptyState loading={isLoading} />}
          </DataPanel>
          <DataPanel title="Sources de trafic" icon={ArrowUpRight}>
            {data?.sources.length ? (
              data.sources.map((row) => (
                <SimpleRow key={row.name} label={row.name} value={row.visitors} />
              ))
            ) : (
              <EmptyState loading={isLoading} />
            )}
          </DataPanel>
        </section>

        <p className="mt-6 flex items-start gap-2 text-xs leading-relaxed text-charcoal-soft">
          <ArrowDownRight size={14} className="mt-0.5 shrink-0 text-[#a87836]" aria-hidden="true" />
          Mesure anonyme : identifiant aléatoire renouvelé après 12 mois, sans adresse IP, email ni
          donnée de formulaire.
        </p>
      </main>
    </div>
  );
}

function DataPanel({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: typeof Users;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 bg-white p-5 sm:p-6">
      <h3 className="flex items-center gap-2 font-serif text-lg">
        <Icon size={16} className="text-[#a87836]" aria-hidden="true" />
        {title}
      </h3>
      <div className="mt-5">{children}</div>
    </div>
  );
}

function Subheading({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p
      className={`mb-2 text-[0.62rem] uppercase tracking-[0.15em] text-charcoal-soft ${className}`}
    >
      {children}
    </p>
  );
}

function SimpleRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-charcoal/8 py-2 text-sm last:border-0">
      <span className="truncate text-charcoal-soft">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function RankRow({ rank, label, value }: { rank: number; label: string; value: string }) {
  return (
    <div className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-2 border-b border-charcoal/8 py-3 last:border-0">
      <span className="font-serif text-sm text-[#a87836]">{String(rank).padStart(2, "0")}</span>
      <span className="truncate text-sm" title={label}>
        {label}
      </span>
      <span className="text-xs tabular-nums text-charcoal-soft">{value}</span>
    </div>
  );
}

function IconRow({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number;
  icon: typeof Monitor;
}) {
  return (
    <div className="flex items-center gap-3 border-b border-charcoal/8 py-3 last:border-0">
      <Icon size={16} className="shrink-0 text-charcoal-soft" aria-hidden="true" />
      <span className="flex-1 text-sm text-charcoal-soft">{label}</span>
      <span className="text-sm tabular-nums">{value}</span>
    </div>
  );
}

function EmptyState({ loading }: { loading: boolean }) {
  return (
    <p className="py-3 text-sm text-charcoal-soft">
      {loading ? "Chargement…" : "Aucune donnée sur cette période."}
    </p>
  );
}

function deviceName(value: string) {
  if (value === "mobile") return "Mobile";
  if (value === "tablet") return "Tablette";
  return "Ordinateur";
}

function deviceIcon(value: string) {
  if (value === "tablet") return Tablet;
  if (value === "desktop") return Monitor;
  return Smartphone;
}
