import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DEFAULT_TOKENS, ExtensionTabStateSchema, type SavedPreset, type SiteRule } from "@/shared/schemas";
import { RulesAndPresets } from "../components/customize/RulesAndPresets";

const baseState = ExtensionTabStateSchema.parse({
  tabId: 11,
  url: "https://example.com/article",
  domain: "example.com",
  tokens: DEFAULT_TOKENS,
  session: {
    startedAt: Date.now() - 2000,
    lastInteractionAt: Date.now() - 1000
  },
  lastUpdated: Date.now()
});

describe("RulesAndPresets", () => {
  it("shows validation help when preset name is too short", async () => {
    render(
      <RulesAndPresets
        state={baseState}
        siteRules={[]}
        presets={[]}
        onSaveSiteRule={vi.fn()}
        onSavePreset={vi.fn()}
        onApplyPreset={vi.fn()}
      />
    );

    await userEvent.click(screen.getByRole("button", { name: "Save Preset" }));

    expect(screen.getByText("Preset name must be at least 2 characters.")).toBeInTheDocument();
  });

  it("applies preset from saved list", async () => {
    const preset: SavedPreset = {
      id: "preset-1",
      name: "Calm reading",
      profileBase: "sensorySensitivity",
      tokens: DEFAULT_TOKENS,
      actions: [],
      createdAt: Date.now() - 1000,
      updatedAt: Date.now() - 500
    };
    const onApplyPreset = vi.fn(async (_presetId: string) => {});
    render(
      <RulesAndPresets
        state={baseState}
        siteRules={[] as SiteRule[]}
        presets={[preset]}
        onSaveSiteRule={vi.fn()}
        onSavePreset={vi.fn()}
        onApplyPreset={onApplyPreset}
      />
    );

    await userEvent.click(screen.getByRole("button", { name: "Apply" }));

    expect(onApplyPreset).toHaveBeenCalledWith("preset-1");
    expect(screen.getByText('Applied preset "Calm reading".')).toBeInTheDocument();
  });
});
