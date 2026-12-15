import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
// frontend/src/config/__tests__ → repo root (vercel.json lives beside frontend/).
const vercelJsonPath = join(__dirname, "..", "..", "..", "..", "vercel.json");

interface VercelHeader {
  key: string;
  value: string;
}

interface VercelConfig {
  headers: Array<{ source: string; headers: VercelHeader[] }>;
  rewrites: Array<{ source: string; destination: string }>;
}

function loadConfig(): { config: VercelConfig; byKey: Record<string, string> } {
  const raw = readFileSync(vercelJsonPath, "utf8");
  const config = JSON.parse(raw) as VercelConfig;
  const byKey: Record<string, string> = {};
  for (const rule of config.headers ?? []) {
    for (const header of rule.headers ?? []) byKey[header.key] = header.value;
  }
  return { config, byKey };
}

describe("vercel.json security configuration", () => {
  it("is valid JSON with headers and the SPA rewrite", () => {
    const { config } = loadConfig();
    expect(Array.isArray(config.headers)).toBe(true);
    expect(config.rewrites).toEqual([{ source: "/(.*)", destination: "/index.html" }]);
  });

  it("applies headers to every route, including /accept-invitation", () => {
    const { config } = loadConfig();
    // The catch-all source covers /, /login, /app, /accept-invitation.
    expect(config.headers[0].source).toBe("/(.*)");
    expect(config.headers[0].headers.length).toBeGreaterThanOrEqual(6);
  });

  it("configures the required security headers", () => {
    const { byKey } = loadConfig();
    expect(byKey["Referrer-Policy"]).toBe("no-referrer");
    expect(byKey["X-Content-Type-Options"]).toBe("nosniff");
    expect(byKey["X-Frame-Options"]).toBe("DENY");
    expect(byKey["Permissions-Policy"]).toContain("camera=()");
    expect(byKey["Permissions-Policy"]).toContain("microphone=()");
    expect(byKey["Permissions-Policy"]).toContain("geolocation=()");
    expect(byKey["Strict-Transport-Security"]).toMatch(/^max-age=\d+$/);
    // includeSubDomains deliberately absent: subdomains outside this
    // deployment must not be forced to HTTPS by this header.
    expect(byKey["Strict-Transport-Security"]).not.toContain("includeSubDomains");
    expect(byKey["Strict-Transport-Security"]).not.toContain("preload");
  });

  it("CSP allows the own origin and the production API only", () => {
    const { byKey } = loadConfig();
    const csp = byKey["Content-Security-Policy"];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain(`connect-src 'self' https://pulsewatch-wviv.onrender.com`);
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    // No wildcard origins, no third-party schemes.
    expect(csp).not.toContain("*");
    expect(csp).not.toContain("http://");
  });

  it("CSP does not permit unsafe script execution", () => {
    const { byKey } = loadConfig();
    const csp = byKey["Content-Security-Policy"];
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("script-src 'self'");
    // unsafe-inline appears only in style-src (required by sonner/recharts
    // runtime <style> injection), never in script-src.
    const scriptSrc = csp.split(";").find((d) => d.trim().startsWith("script-src"));
    expect(scriptSrc).not.toContain("unsafe-inline");
  });
});
