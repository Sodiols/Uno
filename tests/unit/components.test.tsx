// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ColorPicker } from "@/components/game/Dialogs";
import { Hand } from "@/components/game/Hand";
import { card } from "./helpers";

class RO {
  observe() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= RO as unknown as typeof ResizeObserver;

describe("Hand", () => {
  const cards = [card("red-7-1"), card("blue-draw-two-1"), card("wild-draw-four-1")];

  it("names every card for screen readers and marks what is playable", () => {
    render(<Hand cards={cards} playable={new Set(["red-7-1", "wild-draw-four-1"])} myTurn selectedId={null} draggingId={null} onPointerDownCard={() => {}} onActivate={() => {}} animate={false} dealing={false} />);
    expect(screen.getByRole("toolbar", { name: "Your hand, 3 cards" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Red Seven, playable" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Blue Draw Two, cannot be played now" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wild Draw Four, playable" })).toBeInTheDocument();
  });

  it("plays by keyboard, starts drags by pointer, and supports arrow-key movement", () => {
    const onCard = vi.fn();
    const onDown = vi.fn();
    render(<Hand cards={cards} playable={new Set()} myTurn={false} selectedId={null} draggingId={null} onPointerDownCard={onDown} onActivate={onCard} animate={false} dealing={false} />);
    const first = screen.getByRole("button", { name: "Red Seven" });
    fireEvent.click(first, { detail: 0 }); // keyboard-generated click
    expect(onCard).toHaveBeenCalledWith(cards[0]);
    fireEvent.click(first, { detail: 1 }); // a pointer click never plays: dragging does
    expect(onCard).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(first, { button: 0 });
    expect(onDown).toHaveBeenCalledWith(cards[0], expect.anything());
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Blue Draw Two" }));
  });

  it("does not expose card faces through image alt text", () => {
    const { container } = render(<Hand cards={cards} playable={new Set()} myTurn={false} selectedId={null} draggingId={null} onPointerDownCard={() => {}} onActivate={() => {}} animate={false} dealing={false} />);
    for (const img of container.querySelectorAll("img")) expect(img.getAttribute("alt")).toBe("");
  });
});

describe("ColorPicker", () => {
  it("offers four colours by name and count, not colour alone", () => {
    const onPick = vi.fn();
    render(<ColorPicker open onPick={onPick} counts={{ red: 2, yellow: 0, green: 1, blue: 3 }} />);
    expect(screen.getByRole("dialog", { name: "Choose the next colour" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Blue\s*3 in hand/ }));
    expect(onPick).toHaveBeenCalledWith("blue");
    for (const c of ["Red", "Yellow", "Green"]) expect(screen.getByRole("button", { name: new RegExp(c) })).toBeInTheDocument();
  });
});
