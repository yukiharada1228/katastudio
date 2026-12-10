// jsdom + Testing Library + user-event + jest-dom matchers (vitest project "web").
import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Counter } from "./Counter";

describe("Counter (web quality probe)", () => {
  it("counts clicks and is named by its label", async () => {
    const user = userEvent.setup();
    render(<Counter label="Seats" />);
    const value = screen.getByRole("status", { name: "Seats" });
    expect(value).toHaveTextContent("0");
    await user.click(screen.getByRole("button", { name: "Add one" }));
    await user.click(screen.getByRole("button", { name: "Add one" }));
    expect(value).toHaveTextContent("2");
  });

  it("stops at the maximum and disables the button", async () => {
    const user = userEvent.setup();
    render(<Counter label="Seats" initial={1} max={2} />);
    await user.click(screen.getByRole("button", { name: "Add one" }));
    expect(screen.getByRole("status", { name: "Seats" })).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: "Add one" })).toBeDisabled();
  });

  it("runs in jsdom, not in workerd or Node without a DOM", () => {
    expect(navigator.userAgent).toMatch(/jsdom/);
    expect(document.body).toBeInstanceOf(HTMLElement);
  });
});
