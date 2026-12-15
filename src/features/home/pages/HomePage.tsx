import { Link } from "react-router-dom";
import { Activity, ArrowRight, Gauge, LineChart, Zap } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

const features = [
  {
    icon: Gauge,
    title: "HTTP uptime monitoring",
    description:
      "Create monitors for any HTTP endpoint. Pulsewatch performs GET requests on your schedule, records status codes, response times and errors, and keeps a full check history you can page through.",
  },
  {
    icon: Zap,
    title: "Scheduled & manual checks",
    description:
      "Checks run through a BullMQ + Redis worker pipeline. Pause or resume any monitor, trigger an instant manual check, and watch results land seconds later — no fabricated numbers, only real measurements.",
  },
  {
    icon: LineChart,
    title: "Stats & response-time charts",
    description:
      "Uptime percentage, average response time and success counts over the last hour, 24 hours or 7 days, with a live response-time chart drawn from real check records.",
  },
  {
    icon: Activity,
    title: "Automatic incidents",
    description:
      "Incidents open after repeated failures and resolve on recovery. Know exactly when your APIs stopped beating and for how long.",
  },
];

export default function HomePage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
            <Activity className="h-4.5 w-4.5" />
          </span>
          <span className="text-[15px] font-bold tracking-tight">Pulsewatch</span>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <ThemeToggle />
          {isAuthenticated ? (
            <Link to="/app" className="min-w-0">
              <Button size="sm">Open dashboard</Button>
            </Link>
          ) : (
            <>
              <Link to="/login" className="min-w-0">
                <Button variant="ghost" size="sm">
                  Sign in
                </Button>
              </Link>
              <Link to="/register" className="min-w-0">
                <Button size="sm">Get started</Button>
              </Link>
            </>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6">
        <section className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-[11px] font-semibold text-primary">
            <Activity className="h-3 w-3" /> API MONITORING
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Know when your APIs <span className="text-primary">stop beating.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Pulsewatch watches your HTTP endpoints around the clock — uptime, response times,
            incidents — so you hear about outages before your users do.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
            <Link to={isAuthenticated ? "/app" : "/register"}>
              <Button size="lg">
                {isAuthenticated ? "Open dashboard" : "Start monitoring"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            {!isAuthenticated && (
              <Link to="/login">
                <Button variant="outline" size="lg">
                  I already have an account
                </Button>
              </Link>
            )}
          </div>
        </section>

        <section className="mt-14">
          <h2 className="text-center text-lg font-semibold">What Pulsewatch does</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {features.map((feature) => (
              <div key={feature.title} className="rounded-xl border border-border bg-surface p-5">
                <feature.icon className="h-5 w-5 text-primary" aria-hidden="true" />
                <h3 className="mt-3 text-sm font-semibold">{feature.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-14 rounded-xl border border-border bg-surface px-6 py-8 text-center">
          <h2 className="text-lg font-semibold">About this project</h2>
          <p className="mx-auto mt-3 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
            Pulsewatch is a full-stack API monitoring platform: a NestJS backend with PostgreSQL,
            Redis and BullMQ for scheduled check execution, JWT authentication, multi-organization
            membership (OWNER / ADMIN / MEMBER roles), automated incident management with email
            notifications, and this React frontend. It monitors any public HTTP endpoint and
            answers one question continuously: is my API still beating?
          </p>
          <p className="mt-5 text-sm font-semibold">
            Created by{" "}
            <span className="text-primary">Mohammad Kabiri</span>
          </p>
        </section>
      </main>

      <footer className="border-t border-border px-6 py-5 text-center text-xs text-muted-foreground">
        Pulsewatch — created by Mohammad Kabiri
      </footer>
    </div>
  );
}
