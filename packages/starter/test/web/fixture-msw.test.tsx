// E38-06-AT02: component tests of the booking fixture's screens with the API mocked by MSW (test/web/mocks): the
// screens' own tRPC client sends real HTTP requests that MSW answers at the network level (no fetch stub).
// Normal: data from a handler; edge: a delayed answer shows the loading state; failure: API errors are shown
// (query and mutation) and recover on retry; security: a server-side message never reaches the screen.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import i18n from "../../apps/web/src/i18n/config";
import { BookingApp } from "../fixtures/booking/apps/web/src/app";
import { server } from "./mocks/server";
import { ok, trpcError, trpcHandlers } from "./mocks/trpc";

const booking = { id: "bk-1", slot: "2026-12-24T19:00", partySize: 2, status: "active" } as const;

function renderAt(path: string) {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>
        <BookingApp />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe("MSW answers the screens' tRPC requests", () => {
  it("normal: the list shows the bookings a handler returns", async () => {
    server.use(...trpcHandlers({ "booking.list": () => ok([booking]) }));
    renderAt("/bookings");
    expect(await screen.findByRole("link", { name: "2026-12-24T19:00 (2)" })).toBeTruthy();
  });

  it("normal: a mutation sends its input and the created booking appears", async () => {
    const received: unknown[] = [];
    server.use(
      ...trpcHandlers({
        "booking.list": () => ok([]),
        "booking.create": (input) => {
          received.push(input);
          return ok({ ...booking, id: "bk-2", slot: "2027-01-05T08:00", partySize: 5 });
        },
      }),
    );
    renderAt("/bookings");
    expect(await screen.findByText("No bookings yet.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Slot"), { target: { value: "2027-01-05T08:00" } });
    fireEvent.change(screen.getByLabelText("Party size"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Book" }));
    expect(await screen.findByRole("link", { name: "2027-01-05T08:00 (5)" })).toBeTruthy();
    expect(received).toEqual([{ slot: "2027-01-05T08:00", partySize: 5 }]);
  });
});

describe("the booking screen's update and delete (the E2E scenario's last steps)", () => {
  it("saves a change and shows it, then deletes the booking and returns to the list without it", async () => {
    let stored: { id: string; slot: string; partySize: number; status: "active" } | undefined = { ...booking };
    const calls: string[] = [];
    server.use(
      ...trpcHandlers({
        "booking.get": () => (stored ? ok(stored) : trpcError("NOT_FOUND", 404)),
        "booking.list": () => {
          calls.push("list");
          return ok(stored ? [stored] : []);
        },
        "booking.update": (input) => {
          stored = { ...booking, ...(input as { slot: string; partySize: number }) };
          return ok(stored);
        },
        "booking.delete": () => {
          stored = undefined;
          return ok({ id: booking.id });
        },
      }),
    );
    renderAt("/bookings/bk-1");
    const form = await screen.findByRole("form", { name: "Change booking" });
    fireEvent.change(within(form).getByLabelText("Slot"), { target: { value: "2026-12-31T20:00" } });
    fireEvent.change(within(form).getByLabelText("Party size"), { target: { value: "6" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save changes" }));
    expect(await within(form).findByRole("status")).toHaveTextContent("Saved.");
    expect(screen.getByText("2026-12-31T20:00")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Delete booking" }));
    expect(await screen.findByRole("heading", { name: "Bookings" })).toBeTruthy();
    expect(await screen.findByText("No bookings yet.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /2026-12-31T20:00/ })).toBeNull();
  });

  it("failure: a rejected update shows the message and keeps the stored values", async () => {
    server.use(
      ...trpcHandlers({
        "booking.get": () => ok(booking),
        "booking.update": () => trpcError("CONFLICT", 409),
      }),
    );
    renderAt("/bookings/bk-1");
    const form = await screen.findByRole("form", { name: "Change booking" });
    fireEvent.click(within(form).getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This was changed in the meantime.");
    expect(screen.getByText("2026-12-24T19:00")).toBeTruthy();
  });
});

describe("AT02: API errors returned by MSW are shown", () => {
  it("a failed list query shows the error message with a retry that recovers", async () => {
    let failing = true;
    server.use(
      ...trpcHandlers({
        "booking.list": () => (failing ? trpcError("SERVICE_UNAVAILABLE", 503) : ok([booking])),
      }),
    );
    renderAt("/bookings");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("The service is unavailable. Try again later.");

    failing = false;
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("link", { name: "2026-12-24T19:00 (2)" })).toBeTruthy();
  });

  it("a rejected mutation shows its message and keeps the list", async () => {
    server.use(
      ...trpcHandlers({
        "booking.list": () => ok([booking]),
        "booking.create": () => trpcError("CONFLICT", 409),
      }),
    );
    renderAt("/bookings");
    await screen.findByRole("link", { name: "2026-12-24T19:00 (2)" });
    fireEvent.change(screen.getByLabelText("Slot"), { target: { value: "2026-12-24T19:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Book" }));
    expect((await screen.findByRole("alert")).textContent).toBe("This was changed in the meantime.");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("security: the message of an internal error is replaced by a fixed text", async () => {
    server.use(...trpcHandlers({ "booking.get": () => trpcError("INTERNAL_SERVER_ERROR", 500, "db down: canary-msw-5e1b") }));
    renderAt("/bookings/bk-1");
    expect((await screen.findByRole("alert")).textContent).toContain("Something went wrong on the server.");
    expect(document.body.textContent).not.toContain("canary-msw-5e1b");
  });

  it("failure: a non-JSON answer (a proxy's HTML page) shows the connection message", async () => {
    server.use(http.get("*/api/trpc/:procedures", () => HttpResponse.html("<h1>Bad gateway</h1>", { status: 502 })));
    renderAt("/bookings");
    expect((await screen.findByRole("alert", undefined, { timeout: 3000 })).textContent).toContain("Could not reach the server.");
  });
});

describe("edge: a delayed answer", () => {
  it("shows the loading state until the answer arrives", async () => {
    server.use(...trpcHandlers({ "booking.list": () => ok([booking]) }, { delayMs: 150 }));
    renderAt("/bookings");
    expect(screen.getByRole("status").textContent).toBe("Loading…");
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(screen.getByRole("status").textContent).toBe("Loading…");
    expect(await screen.findByRole("link", { name: "2026-12-24T19:00 (2)" })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("the MSW server itself", () => {
  it("answers a procedure without a resolver with NOT_FOUND, as the server does", async () => {
    server.use(...trpcHandlers({}));
    renderAt("/bookings");
    expect((await screen.findByRole("alert")).textContent).toContain("Not found.");
  });

  it("failure: a request that no handler answers is refused instead of reaching the network", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // A closed loopback port that fetch accepts (not on the fetch standard's list of blocked ports).
    const failure = await fetch("http://127.0.0.1:65530/not-mocked").then(
      () => undefined,
      (error: unknown) => error,
    );
    // Refused by MSW: with "bypass" the request would go out and fail on the closed port with another cause.
    expect(String((failure as Error).cause)).toContain('the "error" strategy for the "onUnhandledFrame" option');
    expect(errors.mock.calls.flat().join(" ")).toContain("GET http://127.0.0.1:65530/not-mocked");
  });
});
