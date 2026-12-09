import { Activity } from "lucide-react";

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_top,var(--color-surface-3),var(--color-background))] px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-2 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-primary/15 text-primary">
            <Activity className="h-6 w-6" />
          </span>
          <h1 className="text-2xl font-bold tracking-tight">Pulsewatch</h1>
          <p className="text-sm text-muted-foreground">Know when your APIs stop beating.</p>
        </div>
        {children}
      </div>
    </div>
  );
}
