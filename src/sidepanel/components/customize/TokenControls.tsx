import { useId } from "react";
import { DEFAULT_TOKENS, type AccessibilityTokens } from "@/shared/schemas";

type CustomizeTab = "text" | "layout" | "color" | "motion" | "focus";

type ControlProps = {
  tokens: AccessibilityTokens;
  tab: CustomizeTab;
  onChange: (next: AccessibilityTokens) => void;
};

type SliderProps = {
  label: string;
  description: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  formatValue?: (value: number) => string;
};

type ToggleProps = {
  label: string;
  description: string;
  active: boolean;
  onToggle: () => void;
};

function Slider({ label, description, value, min, max, step, onChange, formatValue }: SliderProps) {
  const valueLabelId = useId();
  const handleValueChange = (nextValue: string) => {
    onChange(Number(nextValue));
  };

  return (
    <label className="block rounded-2xl border border-panelBorder/70 bg-panelBg/30 p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-medium text-panelText">{label}</div>
          <div className="mt-1 text-[11px] leading-5 text-panelMuted">{description}</div>
        </div>
        <div id={valueLabelId} className="rounded-full border border-panelBorder/80 px-2 py-1 text-[11px] text-panelText">
          {formatValue ? formatValue(value) : value.toFixed(2)}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onInput={(event) => handleValueChange(event.currentTarget.value)}
        onChange={(event) => handleValueChange(event.currentTarget.value)}
        className="mt-3 w-full accent-panelAccent"
        aria-valuetext={formatValue ? formatValue(value) : value.toFixed(2)}
        aria-describedby={valueLabelId}
      />
    </label>
  );
}

function Toggle({ label, description, active, onToggle }: ToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      className={`rounded-2xl border p-3 text-left transition ${
        active ? "border-panelAccent/60 bg-panelAccent/12 text-panelText" : "border-panelBorder/80 bg-panelBg/30 text-panelMuted"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">{label}</span>
        <span className={`rounded-full px-2 py-1 text-[10px] uppercase tracking-[0.16em] ${active ? "bg-panelAccent/20 text-panelAccent" : "bg-panelBg/45 text-panelMuted"}`}>
          {active ? "On" : "Off"}
        </span>
      </div>
      <p className="mt-2 text-[11px] leading-5">{description}</p>
    </button>
  );
}

function EnumButtons<T extends string>({
  label,
  description,
  value,
  options,
  onChange
}: {
  label: string;
  description: string;
  value: T;
  options: T[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="rounded-2xl border border-panelBorder/70 bg-panelBg/30 p-3">
      <p className="text-sm font-medium text-panelText">{label}</p>
      <p className="mt-1 text-[11px] leading-5 text-panelMuted">{description}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onChange(option)}
            className={`rounded-full px-3 py-1.5 text-xs ${
              value === option ? "bg-panelAccent text-slate-950" : "border border-panelBorder text-panelMuted"
            }`}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

export function TokenControls({ tokens, tab, onChange }: ControlProps) {
  const set = <K extends keyof AccessibilityTokens>(key: K, value: AccessibilityTokens[K]) =>
    onChange({ ...tokens, [key]: value });

  const applyPreset = (preset: "readability" | "calm" | "focus" | "targets") => {
    if (preset === "readability") {
      onChange({
        ...tokens,
        fontScale: 1.2,
        lineHeight: 1.8,
        letterSpacing: 0.03,
        wordSpacing: 0.14,
        maxLineWidth: 70,
        headingEmphasis: 0.5,
        dyslexiaFontFamily: "lexend"
      });
      return;
    }
    if (preset === "calm") {
      onChange({
        ...tokens,
        contrastMode: "calm",
        lowStimulusMode: true,
        motionReduction: 1,
        clutterReduction: Math.max(tokens.clutterReduction, 0.45),
        navSimplification: Math.max(tokens.navSimplification, 0.3)
      });
      return;
    }
    if (preset === "focus") {
      onChange({
        ...tokens,
        focusMode: true,
        focusIntensity: 0.62,
        progressiveDisclosure: Math.max(tokens.progressiveDisclosure, 0.4),
        summaryDensity: Math.max(tokens.summaryDensity, 0.3),
        readingGuideEnabled: true
      });
      return;
    }
    onChange({
      ...tokens,
      targetSizeBoost: 0.65,
      linkVisibility: 0.85,
      headingEmphasis: Math.max(tokens.headingEmphasis, 0.5)
    });
  };

  return (
    <section className="space-y-4 rounded-[28px] border border-panelBorder bg-panelCard/95 p-5 shadow-soft">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="inline-flex rounded-full border border-panelBorder/80 bg-panelBg/25 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-panelAccent">
            Direct Controls
          </div>
          <h3 className="mt-3 text-base font-semibold text-panelText">Fine-Tune The Active Adaptation</h3>
          <p className="mt-1 max-w-[40ch] text-xs leading-5 text-panelMuted">
            These controls change the deterministic token model directly. Start with a quick preset, then adjust advanced sliders if needed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange(DEFAULT_TOKENS)}
          className="rounded-full border border-panelBorder px-4 py-2 text-xs font-semibold text-panelMuted"
        >
          Reset Tokens
        </button>
      </div>

      <div className="rounded-2xl border border-panelBorder/70 bg-panelBg/30 p-3">
        <p className="text-sm font-medium text-panelText">Quick intent presets</p>
        <p className="mt-1 text-[11px] leading-5 text-panelMuted">Apply common accessibility combinations in one step.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="rounded-full border border-panelBorder px-3 py-1.5 text-xs text-panelText" onClick={() => applyPreset("readability")}>
            Readability boost
          </button>
          <button type="button" className="rounded-full border border-panelBorder px-3 py-1.5 text-xs text-panelText" onClick={() => applyPreset("calm")}>
            Calm visuals
          </button>
          <button type="button" className="rounded-full border border-panelBorder px-3 py-1.5 text-xs text-panelText" onClick={() => applyPreset("focus")}>
            Focus mode
          </button>
          <button type="button" className="rounded-full border border-panelBorder px-3 py-1.5 text-xs text-panelText" onClick={() => applyPreset("targets")}>
            Larger targets
          </button>
        </div>
      </div>

      {tab === "text" ? (
        <fieldset className="grid gap-3">
          <legend className="text-sm font-semibold text-panelText">Text controls</legend>
          <Slider
            label="Font Scale"
            description="Raise or lower the base reading size."
            value={tokens.fontScale}
            min={0.8}
            max={2.2}
            step={0.01}
            onChange={(value) => set("fontScale", value)}
          />
          <Slider
            label="Line Height"
            description="Increase vertical breathing room for multi-line reading."
            value={tokens.lineHeight}
            min={1}
            max={2.2}
            step={0.01}
            onChange={(value) => set("lineHeight", value)}
          />
          <Slider
            label="Letter Spacing"
            description="Separate characters slightly to improve visual distinction."
            value={tokens.letterSpacing}
            min={0}
            max={0.2}
            step={0.005}
            onChange={(value) => set("letterSpacing", value)}
          />
          <Slider
            label="Word Spacing"
            description="Increase spacing between words for easier tracking."
            value={tokens.wordSpacing}
            min={0}
            max={0.5}
            step={0.01}
            onChange={(value) => set("wordSpacing", value)}
          />
          <Slider
            label="Max Line Width"
            description="Constrain long paragraphs so each line stays easier to follow."
            value={tokens.maxLineWidth}
            min={35}
            max={120}
            step={1}
            onChange={(value) => set("maxLineWidth", value)}
            formatValue={(value) => `${value.toFixed(0)}ch`}
          />
          <Slider
            label="Heading Emphasis"
            description="Strengthen headings for faster structural scanning."
            value={tokens.headingEmphasis}
            min={0}
            max={1}
            step={0.01}
            onChange={(value) => set("headingEmphasis", value)}
          />
          <EnumButtons
            label="Reading Font"
            description="Choose the font family used by the extension-owned reading layer."
            value={tokens.dyslexiaFontFamily}
            options={["system", "lexend", "opendyslexic"]}
            onChange={(value) => set("dyslexiaFontFamily", value)}
          />
        </fieldset>
      ) : null}

      {tab === "layout" ? (
        <fieldset className="grid gap-3">
          <legend className="text-sm font-semibold text-panelText">Layout controls</legend>
          <Slider
            label="Clutter Reduction"
            description="Dim peripheral regions so the core task stands out."
            value={tokens.clutterReduction}
            min={0}
            max={1}
            step={0.01}
            onChange={(value) => set("clutterReduction", value)}
          />
          <Slider
            label="Navigation Simplification"
            description="Compress navigation chrome and reduce wayfinding noise."
            value={tokens.navSimplification}
            min={0}
            max={1}
            step={0.01}
            onChange={(value) => set("navSimplification", value)}
          />
          <Slider
            label="Progressive Disclosure"
            description="Reveal content in smaller chunks instead of all at once."
            value={tokens.progressiveDisclosure}
            min={0}
            max={1}
            step={0.01}
            onChange={(value) => set("progressiveDisclosure", value)}
          />
          <Slider
            label="Summary Density"
            description="Control how strongly the extension favors summary-first reading."
            value={tokens.summaryDensity}
            min={0}
            max={1}
            step={0.01}
            onChange={(value) => set("summaryDensity", value)}
          />
        </fieldset>
      ) : null}

      {tab === "color" ? (
        <fieldset className="grid gap-3">
          <legend className="text-sm font-semibold text-panelText">Color controls</legend>
          <EnumButtons
            label="Contrast Mode"
            description="Switch the overall visual treatment used by the adaptation layer."
            value={tokens.contrastMode}
            options={["default", "enhanced", "high", "calm"]}
            onChange={(value) => set("contrastMode", value)}
          />
          <Slider
            label="Link Visibility"
            description="Make links easier to discover through stronger underline treatment."
            value={tokens.linkVisibility}
            min={0}
            max={1}
            step={0.01}
            onChange={(value) => set("linkVisibility", value)}
          />
          <div className="grid gap-3 md:grid-cols-2">
            <Toggle
              label="Low-Stimulus Mode"
              description="Tone down saturation and overall sensory intensity."
              active={tokens.lowStimulusMode}
              onToggle={() => set("lowStimulusMode", !tokens.lowStimulusMode)}
            />
            <Toggle
              label="Plain-Language Assist"
              description="Bias summary and form affordances toward simpler interpretation cues."
              active={tokens.plainLanguageAssist}
              onToggle={() => set("plainLanguageAssist", !tokens.plainLanguageAssist)}
            />
          </div>
        </fieldset>
      ) : null}

      {tab === "motion" ? (
        <fieldset className="grid gap-3">
          <legend className="text-sm font-semibold text-panelText">Motion controls</legend>
          <Slider
            label="Motion Reduction"
            description="Reduce motion and animation intensity throughout the page."
            value={tokens.motionReduction}
            min={0}
            max={1}
            step={0.01}
            onChange={(value) => set("motionReduction", value)}
          />
          <Slider
            label="Summary Density"
            description="Increase or reduce the summary-first overlay emphasis."
            value={tokens.summaryDensity}
            min={0}
            max={1}
            step={0.01}
            onChange={(value) => set("summaryDensity", value)}
          />
          <div className="grid gap-3 md:grid-cols-2">
            <Toggle
              label="Low-Stimulus Mode"
              description="Calm the visual atmosphere using softer intensity."
              active={tokens.lowStimulusMode}
              onToggle={() => set("lowStimulusMode", !tokens.lowStimulusMode)}
            />
            <Toggle
              label="Reading Guide"
              description="Render a line guide that follows the cursor."
              active={tokens.readingGuideEnabled}
              onToggle={() => set("readingGuideEnabled", !tokens.readingGuideEnabled)}
            />
          </div>
        </fieldset>
      ) : null}

      {tab === "focus" ? (
        <fieldset className="grid gap-3">
          <legend className="text-sm font-semibold text-panelText">Focus controls</legend>
          <Slider
            label="Focus Intensity"
            description="Increase how strongly peripheral regions are de-emphasized."
            value={tokens.focusIntensity}
            min={0}
            max={1}
            step={0.01}
            onChange={(value) => set("focusIntensity", value)}
          />
          <Slider
            label="Target Size Boost"
            description="Increase minimum hit area for links, buttons, and controls."
            value={tokens.targetSizeBoost}
            min={0}
            max={1}
            step={0.01}
            onChange={(value) => set("targetSizeBoost", value)}
          />
          <div className="grid gap-3 md:grid-cols-2">
            <Toggle
              label="Focus Mode"
              description="Push attention toward the primary reading path."
              active={tokens.focusMode}
              onToggle={() => set("focusMode", !tokens.focusMode)}
            />
            <Toggle
              label="Reading Guide"
              description="Enable the movable reading ruler."
              active={tokens.readingGuideEnabled}
              onToggle={() => set("readingGuideEnabled", !tokens.readingGuideEnabled)}
            />
            <Toggle
              label="Plain-Language Assist"
              description="Bias summary and form cues toward simpler interpretation."
              active={tokens.plainLanguageAssist}
              onToggle={() => set("plainLanguageAssist", !tokens.plainLanguageAssist)}
            />
            <Toggle
              label="Low-Stimulus Mode"
              description="Keep the page visually calmer while focusing."
              active={tokens.lowStimulusMode}
              onToggle={() => set("lowStimulusMode", !tokens.lowStimulusMode)}
            />
          </div>
        </fieldset>
      ) : null}
    </section>
  );
}
