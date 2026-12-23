import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DEMO_USER, apiError, createMockApi, installFetchMock, jsonResponse, renderApp } from "./test-utils";

function dashboardOverrides(request: { method: string; url: string }) {
  if (request.method === "GET" && request.url.startsWith("/api/forms")) return jsonResponse({ forms: [] });
  if (request.method === "GET" && request.url.startsWith("/api/history")) return jsonResponse({ history: [] });
  return undefined;
}

describe("LoginPage", () => {
  it("offers demo sign-in when Google isn't configured, then lands on the dashboard", async () => {
    const mock = createMockApi({
      user: null,
      overrides: (request) => {
        if (request.method === "POST" && request.url === "/api/auth/demo-login") {
          return jsonResponse({ user: DEMO_USER });
        }
        return dashboardOverrides(request);
      },
    });
    const user = userEvent.setup();
    renderApp(["/login"]);

    expect(await screen.findByRole("heading", { name: "Sign in to get started" })).toBeInTheDocument();
    expect(screen.getByText("Google sign-in isn't configured")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Continue with Google/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Local demo mode:/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Continue with demo account/i }));

    expect(await screen.findByRole("heading", { name: "Your forms" })).toBeInTheDocument();
    expect(screen.getByText("Welcome back, Demo")).toBeInTheDocument();
    const demoCall = mock.requests.find((request) => request.url === "/api/auth/demo-login");
    expect(demoCall?.method).toBe("POST");
    expect(demoCall?.headers["x-csrf-token"]).toBeTruthy();
  });

  it("shows the Google button with a safely encoded next path when OAuth is configured", async () => {
    createMockApi({
      user: null,
      config: { googleEnabled: true, integrationMode: "live" },
    });
    renderApp(["/login?next=%2Fgenerate"]);

    const googleLink = await screen.findByRole("link", { name: /Continue with Google/i });
    expect(googleLink).toHaveAttribute("href", "/api/auth/google?next=%2Fgenerate");
    // Both sign-in methods are available.
    expect(screen.getByRole("button", { name: /Continue with demo account/i })).toBeInTheDocument();
    expect(screen.queryByText("Google sign-in isn't configured")).not.toBeInTheDocument();
    expect(screen.queryByText(/Local demo mode:/)).not.toBeInTheDocument();
  });

  it("rejects off-site next values so the OAuth flow can't be used as an open redirect", async () => {
    createMockApi({ user: null, config: { googleEnabled: true } });
    renderApp(["/login?next=%2F%2Fevil.example%2Fphish"]);

    const googleLink = await screen.findByRole("link", { name: /Continue with Google/i });
    expect(googleLink).toHaveAttribute("href", "/api/auth/google?next=%2F");
  });

  it("explains OAuth callback errors in plain language", async () => {
    createMockApi({ user: null });
    renderApp(["/login?error=google_denied"]);

    expect(
      await screen.findByText("Google sign-in was cancelled. Try again whenever you're ready."),
    ).toBeInTheDocument();
  });

  it("falls back to a generic message for unknown OAuth errors", async () => {
    createMockApi({ user: null });
    renderApp(["/login?error=something_new"]);

    expect(await screen.findByText("Sign-in failed. Please try again.")).toBeInTheDocument();
  });

  it("shows a helpful error when demo sign-in fails", async () => {
    createMockApi({
      user: null,
      overrides: (request) => {
        if (request.method === "POST" && request.url === "/api/auth/demo-login") {
          return apiError(403, "DEMO_AUTH_DISABLED", "Demo sign-in is disabled on this server.");
        }
        return undefined;
      },
    });
    const user = userEvent.setup();
    renderApp(["/login"]);

    await user.click(await screen.findByRole("button", { name: /Continue with demo account/i }));
    expect(await screen.findByText("Demo sign-in is disabled on this server.")).toBeInTheDocument();
    // Still on the login page.
    expect(screen.getByRole("heading", { name: "Sign in to get started" })).toBeInTheDocument();
  });

  it("redirects already-authenticated users away from /login", async () => {
    createMockApi({
      user: DEMO_USER,
      overrides: (request) => dashboardOverrides(request),
    });
    renderApp(["/login"]);

    expect(await screen.findByRole("heading", { name: "Your forms" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sign in to get started" })).not.toBeInTheDocument();
  });

  it("recovers from a failed boot when the user retries after the backend comes back", async () => {
    let failNextConfig = true;
    installFetchMock((request) => {
      if (request.method === "GET" && request.url === "/api/auth/config") {
        if (failNextConfig) {
          failNextConfig = false;
          return apiError(503, "SERVICE_UNAVAILABLE", "The service is starting up.");
        }
        return jsonResponse({
          googleEnabled: false,
          demoEnabled: true,
          demoAuthEnabled: true,
          integrationMode: "mock",
        });
      }
      if (request.method === "GET" && request.url === "/api/auth/me") return jsonResponse({ user: null });
      return undefined;
    });
    const user = userEvent.setup();
    renderApp(["/login"]);

    expect(await screen.findByText("We couldn't load the app configuration.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Continue with demo account/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("button", { name: /Continue with demo account/i })).toBeInTheDocument();
    expect(screen.queryByText("We couldn't load the app configuration.")).not.toBeInTheDocument();
  });

  it("sends unauthenticated visitors from a protected page to login and returns them afterwards", async () => {
    createMockApi({
      user: null,
      overrides: (request) => {
        if (request.method === "POST" && request.url === "/api/auth/demo-login") {
          return jsonResponse({ user: DEMO_USER });
        }
        return undefined;
      },
    });
    const user = userEvent.setup();
    renderApp(["/generate"]);

    expect(await screen.findByRole("heading", { name: "Sign in to get started" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Continue with demo account/i }));
    expect(await screen.findByRole("heading", { name: "What form do you need?" })).toBeInTheDocument();
  });
});
