// The booking fixture's screens (test/fixtures/booking/apps/web) against the fixture API served in-process:
// route transitions, typed query and mutation, the cache write after a mutation (E38-02-AT02), the per-user cache
// (AT03), error and loading states, offline, and the 401 navigation (test plan normal / edge / failure).
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter, useLocation } from "react-router";
import { describe, expect, it } from "vitest";
import i18n from "../../apps/web/src/i18n/config";
import * as queryClientModule from "../../apps/web/src/lib/query-client";
import { BookingApp } from "../fixtures/booking/apps/web/src/app";
import { trpc } from "../fixtures/booking/apps/web/src/lib/trpc";
import { MAX_LIST_LIMIT } from "../fixtures/booking/packages/modules/booking/application/list-bookings";
import type { ActiveBooking } from "../fixtures/booking/packages/modules/booking/domain/booking";
import { deferred, serveFixtureApi, trpcErrorResponse } from "./fixture-api";

function LocationProbe(): ReactNode {
  const location = useLocation();
  return <pre data-testid="location">{`${location.pathname}${location.search}|${JSON.stringify(location.state)}`}</pre>;
}

function renderApp(path: string, userId: string | null = null) {
  const tree = (user: string | null) => (
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>
        <BookingApp userId={user} />
        <LocationProbe />
      </MemoryRouter>
    </I18nextProvider>
  );
  const result = render(tree(userId));
  return { ...result, switchUser: (user: string | null) => result.rerender(tree(user)) };
}

const location = () => screen.getByTestId("location").textContent;

async function book(slot: string, partySize: number) {
  fireEvent.change(screen.getByLabelText("Slot"), { target: { value: slot } });
  fireEvent.change(screen.getByLabelText("Party size"), { target: { value: String(partySize) } });
  fireEvent.click(screen.getByRole("button", { name: "Book" }));
  await act(async () => {});
}

const seed = (id: string, slot: string, partySize = 2) =>
  ({ id, slot, partySize, status: "active" }) as unknown as ActiveBooking;

describe("query and mutation through the typed tRPC client", () => {
  it("AT02: a created booking appears in the list from the cache, without fetching the list again", async () => {
    const api = serveFixtureApi();
    renderApp("/bookings");
    expect(await screen.findByText("No bookings yet.")).toBeTruthy();
    expect(api.count("booking.list")).toBe(1);

    await book("2026-12-24T19:00", 4);
    expect(await screen.findByRole("link", { name: "2026-12-24T19:00 (4)" })).toBeTruthy();
    // Let any background refetch that an invalidation would have started run.
    await act(() => new Promise((r) => setTimeout(r, 50)));

    expect(api.count("booking.create")).toBe(1);
    expect(api.count("booking.list")).toBe(1);
    expect(queryClientModule.appQueryClient.getQueryData(trpc.booking.list.queryKey())).toEqual([
      { id: "bk-1", slot: "2026-12-24T19:00", partySize: 4, status: "active" },
    ]);
    // The cache agrees with the server.
    expect(await api.repository().list(MAX_LIST_LIMIT)).toEqual([{ id: "bk-1", slot: "2026-12-24T19:00", partySize: 4, status: "active" }]);
  });

  it("a cancellation updates its row in place, without fetching the list again", async () => {
    const api = serveFixtureApi();
    await api.repository().add(seed("bk-a", "2026-12-24T19:00"));
    renderApp("/bookings");
    const row = (await screen.findByRole("link", { name: "2026-12-24T19:00 (2)" })).closest("li");
    expect(row).not.toBeNull();
    fireEvent.click(within(row as HTMLElement).getByRole("button", { name: "Cancel booking" }));
    await waitFor(() => expect(within(row as HTMLElement).getByText("cancelled")).toBeTruthy());
    expect(within(row as HTMLElement).queryByRole("button", { name: "Cancel booking" })).toBeNull();
    expect(api.count("booking.cancel")).toBe(1);
    expect(api.count("booking.list")).toBe(1);
  });

  it("shows the server's validation message for a rejected mutation and keeps the list", async () => {
    const api = serveFixtureApi();
    await api.repository().add(seed("bk-a", "2026-12-24T19:00"));
    renderApp("/bookings");
    await screen.findByRole("link", { name: "2026-12-24T19:00 (2)" });
    await book("2026-12-25T12:30", 9);
    expect((await screen.findByRole("alert")).textContent).toBe("Party size must be between 1 and 8.");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(await api.repository().list(MAX_LIST_LIMIT)).toHaveLength(1);
  });
});

describe("routes", () => {
  it("moves from the list to a booking and back", async () => {
    const api = serveFixtureApi();
    await api.repository().add(seed("bk-a", "2026-12-24T19:00", 3));
    renderApp("/bookings");
    fireEvent.click(await screen.findByRole("link", { name: "2026-12-24T19:00 (3)" }));
    expect(await screen.findByRole("heading", { name: "Booking" })).toBeTruthy();
    expect(location()).toBe("/bookings/bk-a|null");
    expect(await screen.findByText("3")).toBeTruthy();
    expect(api.count("booking.get")).toBe(1);

    fireEvent.click(screen.getByRole("link", { name: "All bookings" }));
    expect(await screen.findByRole("heading", { name: "Bookings" })).toBeTruthy();
    expect(location()).toBe("/bookings|null");
    // The list is shown from the cache at once (and revalidated in the background).
    expect(screen.getByRole("link", { name: "2026-12-24T19:00 (3)" })).toBeTruthy();
  });

  it("edge: an unknown path shows the not-found page with a way back", async () => {
    serveFixtureApi();
    renderApp("/no/such/page");
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to the start page" }).getAttribute("href")).toBe("/");
  });

  it("an unknown booking id shows the API's not-found message", async () => {
    serveFixtureApi();
    renderApp("/bookings/missing");
    expect((await screen.findByRole("alert")).textContent).toContain("Booking not found.");
  });
});

describe("loading, errors and the network", () => {
  it("shows loading, then a failed query with a retry that recovers", async () => {
    const api = serveFixtureApi();
    const list = api.repository().list.bind(api.repository());
    let failing = true;
    api.repository().list = (limit) => (failing ? Promise.reject(new Error("db down: canary-91c2")) : list(limit));
    renderApp("/bookings");
    expect(screen.getByRole("status").textContent).toBe("Loading…");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("The service is unavailable. Try again later.");
    // The adapter's message never reaches the screen.
    expect(document.body.textContent).not.toContain("canary-91c2");

    failing = false;
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No bookings yet.")).toBeTruthy();
    expect(api.count("booking.list")).toBe(2);
  });

  it("edge: offline pauses the query without a request, and it loads when the connection is back", async () => {
    const api = serveFixtureApi();
    act(() => onlineManager.setOnline(false));
    renderApp("/bookings");
    expect((await screen.findByRole("status")).textContent).toBe(
      "You are offline. The data will load when the connection is back.",
    );
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(api.count("booking.list")).toBe(0);

    act(() => onlineManager.setOnline(true));
    expect(await screen.findByText("No bookings yet.")).toBeTruthy();
    expect(api.count("booking.list")).toBe(1);
  });

  it("edge: a network failure shows the connection message, and retrying succeeds once the network is back", async () => {
    const api = serveFixtureApi();
    let down = true;
    api.intercept(() => (down ? Promise.reject(new TypeError("Failed to fetch")) : undefined));
    renderApp("/bookings");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Could not reach the server.");
    down = false;
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No bookings yet.")).toBeTruthy();
  });

  it("failure: a 401 from the API leads to the sign-in page; the previous page is kept in history state, not the URL", async () => {
    const api = serveFixtureApi();
    api.intercept((procedures) => trpcErrorResponse(procedures, "UNAUTHORIZED", 401));
    renderApp("/bookings?view=all");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy();
    expect(location()).toBe('/sign-in|{"from":"/bookings?view=all"}');
  });

  it("failure: other API errors do not navigate", async () => {
    const api = serveFixtureApi();
    api.intercept((procedures) => trpcErrorResponse(procedures, "FORBIDDEN", 403));
    renderApp("/bookings");
    expect((await screen.findByRole("alert")).textContent).toContain("You do not have permission for this.");
    expect(location()).toBe("/bookings|null");
  });
});

describe("the query cache belongs to one user (AT03)", () => {
  it("switching the user discards the previous user's cache before anything renders", async () => {
    const api = serveFixtureApi();
    api.signIn("user-a");
    await api.repository().add(seed("bk-a", "2026-12-24T19:00", 2));
    api.signIn("user-b");
    await api.repository().add(seed("bk-b", "2027-01-05T08:00", 5));

    api.signIn("user-a");
    const view = renderApp("/bookings", "user-a");
    expect(await screen.findByRole("link", { name: "2026-12-24T19:00 (2)" })).toBeTruthy();
    const clientOfA = queryClientModule.appQueryClient;
    expect(clientOfA.getQueryData(trpc.booking.list.queryKey())).toHaveLength(1);

    // B's list is held back, so the screen state between the switch and B's data can be inspected.
    const held = deferred<void>();
    api.intercept(async () => {
      await held.promise;
      return undefined;
    });
    api.signIn("user-b");
    view.switchUser("user-b");
    await act(async () => {});

    expect(clientOfA.getQueryCache().getAll()).toHaveLength(0);
    expect(queryClientModule.appQueryClient).not.toBe(clientOfA);
    expect(screen.queryByText("2026-12-24T19:00 (2)")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Loading…");

    api.intercept(undefined);
    held.resolve();
    expect(await screen.findByRole("link", { name: "2027-01-05T08:00 (5)" })).toBeTruthy();
    expect(screen.queryByText("2026-12-24T19:00 (2)")).toBeNull();
    expect(api.count("booking.list")).toBe(2);
  });

  it("a mutation of the previous user that settles after the switch does not reach the new user's cache", async () => {
    const api = serveFixtureApi();
    api.signIn("user-a");
    const view = renderApp("/bookings", "user-a");
    await screen.findByText("No bookings yet.");

    const held = deferred<void>();
    api.intercept(async (procedures) => {
      if (procedures.includes("booking.create")) await held.promise;
      return undefined;
    });
    await book("2026-12-24T19:00", 2);
    await waitFor(() => expect(api.count("booking.create")).toBe(1));

    api.signIn("user-b");
    view.switchUser("user-b");
    expect(await screen.findByText("No bookings yet.")).toBeTruthy();

    held.resolve();
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(screen.queryByText("2026-12-24T19:00 (2)")).toBeNull();
    expect(queryClientModule.appQueryClient.getQueryData(trpc.booking.list.queryKey())).toEqual([]);
  });

  it("re-rendering with the same user keeps the cache", async () => {
    const api = serveFixtureApi();
    const view = renderApp("/bookings", "user-a");
    await screen.findByText("No bookings yet.");
    const client = queryClientModule.appQueryClient;
    view.switchUser("user-a");
    await act(async () => {});
    expect(queryClientModule.appQueryClient).toBe(client);
    expect(screen.getByText("No bookings yet.")).toBeTruthy();
    expect(api.count("booking.list")).toBe(1);
  });
});
