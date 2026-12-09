import { StrictMode, type ReactElement } from "react";
import { createMemoryRouter, RouterProvider, MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { Toaster } from "sonner";
import { AuthProvider } from "@/context/AuthContext";
import { OrganizationProvider } from "@/context/OrganizationContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { RequireOrganization } from "@/features/organizations/components/RequireOrganization";
import { TOKEN_STORAGE_KEY, storeToken } from "@/lib/api-client";
import { mockToken } from "./mocks/handlers";

function freshQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

/** Simple render for pages that don't need a route param (login/register). */
export function renderWithProviders(ui: ReactElement) {
  return render(
    <QueryClientProvider client={freshQueryClient()}>
      <ThemeProvider>
        <AuthProvider>
          <OrganizationProvider>
            <MemoryRouter>
              {ui}
              <Toaster />
            </MemoryRouter>
          </OrganizationProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

/**
 * Renders routes under the same /app/:organizationId nesting the real app
 * uses, so RequireOrganization bridges the URL's organization id into the
 * organization context (role hints included).
 */
export function renderAtRoute(
  routes: { path: string; element: ReactElement }[],
  initialUrl: string,
) {
  const parentPrefix = "/app/:organizationId";
  const nested = routes.filter(({ path }) => path.startsWith(parentPrefix + "/"));
  const top = routes.filter(({ path }) => !path.startsWith(parentPrefix + "/"));
  const router = createMemoryRouter(
    [
      ...top,
      {
        path: parentPrefix,
        element: <RequireOrganization />,
        children: nested.map(({ path, element }) => ({
          // Strip the parent prefix so nested paths are relative, as in app/router.tsx.
          path: path.slice(parentPrefix.length + 1),
          element,
        })),
      },
    ],
    { initialEntries: [initialUrl] },
  );
  return render(
    <StrictMode>
      <QueryClientProvider client={freshQueryClient()}>
        <ThemeProvider>
          <AuthProvider>
            <OrganizationProvider>
              <RouterProvider router={router} />
              <Toaster />
            </OrganizationProvider>
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

export function authenticate(organizationId = "org-1"): void {
  storeToken(mockToken);
  // Seed the optimistic OWNER role hint so admin actions render in tests;
  // the backend (MSW) still enforces real authorization on each request.
  try {
    localStorage.setItem("pulsewatch.roles", JSON.stringify({ [organizationId]: "OWNER" }));
  } catch {
    /* ignore */
  }
}

export function clearAuthentication(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem("pulsewatch.roles");
  localStorage.removeItem("pulsewatch.roster.org-1");
}
