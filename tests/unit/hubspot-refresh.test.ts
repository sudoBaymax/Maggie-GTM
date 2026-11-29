import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Tests the HubSpot 401 → refresh → retry logic in the data route.
 * Mocks fetch to simulate provider responses without real network calls.
 */

// Mock prisma before importing anything that uses it
vi.mock("@/lib/prisma", () => ({
  prisma: {
    connector: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

// Mock auth
vi.mock("@/lib/auth", () => ({
  auth: vi.fn().mockResolvedValue({
    user: { id: "test-user", email: "joe@magnihq.com", role: "ADMIN" },
  }),
}));

describe("HubSpot 401 → refresh → retry", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("retries with a refreshed token after a 401", async () => {
    const { prisma } = await import("@/lib/prisma");

    // Connector has an OAuth token for refresh
    (prisma.connector.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      connectorType: "hubspot",
      status: "CONNECTED",
      apiKey: "expired-token",
      oauthToken: "refresh-token-123",
      config: { expiresAt: "2020-01-01T00:00:00Z" },
    });

    (prisma.connector.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

    // Set HubSpot env vars for refresh
    process.env.HUBSPOT_CLIENT_ID = "test-client-id";
    process.env.HUBSPOT_CLIENT_SECRET = "test-client-secret";

    let callCount = 0;
    const mockFetch = vi.fn().mockImplementation((url: string) => {
      const urlStr = String(url);

      // HubSpot CRM calls: first returns 401, retry returns 200
      if (urlStr.includes("hubapi.com/crm")) {
        callCount++;
        if (callCount <= 2) {
          // First two calls (contacts + deals) return 401
          return Promise.resolve({
            ok: false,
            status: 401,
            text: () => Promise.resolve('{"message":"Unauthorized"}'),
            json: () => Promise.resolve({ message: "Unauthorized" }),
          });
        }
        // Retry calls return 200
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ results: [], total: 0 }),
          text: () => Promise.resolve(""),
        });
      }

      // Token refresh call
      if (urlStr.includes("oauth/v1/token")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              access_token: "new-valid-token",
              refresh_token: "new-refresh-token",
              expires_in: 1800,
              token_type: "bearer",
            }),
          text: () => Promise.resolve(""),
        });
      }

      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({}),
        text: () => Promise.resolve(""),
      });
    });

    vi.stubGlobal("fetch", mockFetch);

    // Import the route handler
    const { GET } = await import("@/app/api/data/route");
    const { NextRequest } = await import("next/server");
    const request = new NextRequest("http://localhost:3000/api/data?provider=hubspot");
    const response = await GET(request as never);
    const body = await response.json();

    // Should have called the refresh endpoint
    const refreshCall = mockFetch.mock.calls.find(
      (c: unknown[]) => String(c[0]).includes("oauth/v1/token")
    );
    expect(refreshCall).toBeDefined();

    // Should have retried after refresh
    expect(callCount).toBeGreaterThan(2);

    // Should have updated the connector with the new token
    expect(prisma.connector.update).toHaveBeenCalled();

    // Response should contain data, not an error
    expect(body.provider).toBe("hubspot");

    // Cleanup
    delete process.env.HUBSPOT_CLIENT_ID;
    delete process.env.HUBSPOT_CLIENT_SECRET;
    vi.unstubAllGlobals();
  });

  it("shows clear error for private-app token (no refresh token) on 401", async () => {
    const { prisma } = await import("@/lib/prisma");

    // Connector has NO refresh token (private-app token)
    (prisma.connector.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      connectorType: "hubspot",
      status: "CONNECTED",
      apiKey: "pat-na1-expired",
      oauthToken: null,
      config: null,
    });

    const mockFetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("hubapi.com/crm")) {
        return Promise.resolve({
          ok: false,
          status: 401,
          text: () => Promise.resolve('{"message":"Unauthorized"}'),
          json: () => Promise.resolve({ message: "Unauthorized" }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });

    vi.stubGlobal("fetch", mockFetch);

    const { GET } = await import("@/app/api/data/route");
    const { NextRequest } = await import("next/server");
    const request = new NextRequest("http://localhost:3000/api/data?provider=hubspot");
    const response = await GET(request as never);
    const body = await response.json();

    expect(body.error).toContain("401");
    expect(body.error).toContain("Reconnect");

    vi.unstubAllGlobals();
  });
});
