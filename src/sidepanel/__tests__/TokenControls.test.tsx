import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DEFAULT_TOKENS } from "@/shared/schemas";
import { TokenControls } from "../components/customize/TokenControls";

describe("TokenControls", () => {
  it("applies quick readability preset in one click", async () => {
    const onChange = vi.fn();
    render(<TokenControls tokens={DEFAULT_TOKENS} tab="text" onChange={onChange} />);

    await userEvent.click(screen.getByRole("button", { name: "Readability boost" }));

    expect(onChange).toHaveBeenCalled();
    const latest = onChange.mock.calls.at(-1)?.[0];
    expect(latest.dyslexiaFontFamily).toBe("lexend");
    expect(latest.fontScale).toBeGreaterThan(DEFAULT_TOKENS.fontScale);
    expect(latest.lineHeight).toBeGreaterThan(DEFAULT_TOKENS.lineHeight);
  });

  it("exposes toggle state with aria-pressed", async () => {
    const onChange = vi.fn();
    render(<TokenControls tokens={{ ...DEFAULT_TOKENS, focusMode: false }} tab="focus" onChange={onChange} />);

    const focusToggle = screen.getByRole("button", { name: /Focus Mode Off/i });
    expect(focusToggle).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(focusToggle);

    const latest = onChange.mock.calls.at(-1)?.[0];
    expect(latest.focusMode).toBe(true);
  });
});
