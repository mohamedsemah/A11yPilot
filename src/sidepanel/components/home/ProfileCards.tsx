import { motion } from "framer-motion";
import { PROFILE_DEFINITIONS, PROFILE_ORDER } from "@/shared/profiles";
import type { ProfileType } from "@/shared/schemas";

type Props = {
  activeProfile: ProfileType | null;
  onApply: (profile: ProfileType) => void;
  onCustomize: (profile: ProfileType) => void;
};

export function ProfileCards({ activeProfile, onApply, onCustomize }: Props) {
  return (
    <section className="grid gap-3" aria-labelledby="profile-cards-title">
      <div>
        <h2 id="profile-cards-title" className="text-base font-semibold text-panelText">
          Quick Start Profiles
        </h2>
        <p className="mt-1 text-xs leading-5 text-panelMuted">Choose the closest fit, then customize for the current page.</p>
      </div>
      {PROFILE_ORDER.map((profile) => {
        const definition = PROFILE_DEFINITIONS[profile];
        const isActive = activeProfile === profile;

        return (
          <motion.article
            key={profile}
            layout
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className={`rounded-[28px] border p-5 shadow-soft transition ${
              isActive
                ? "border-panelAccent/75 bg-[linear-gradient(135deg,rgba(96,165,250,0.12),rgba(15,23,42,0.78))]"
                : "border-panelBorder bg-panelCard/95"
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2">
                <div className="inline-flex rounded-full border border-panelBorder/80 bg-panelBg/25 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-panelMuted">
                  {definition.title}
                </div>
                <div>
                  <h3 className="text-base font-semibold text-panelText">{definition.summary}</h3>
                  <p className="mt-2 text-xs leading-5 text-panelMuted">
                    Best for: {definition.priorities.join(", ")}.
                  </p>
                </div>
              </div>

              {isActive ? (
                <span className="rounded-full border border-panelGood/35 bg-panelGood/10 px-3 py-1 text-[10px] uppercase tracking-[0.16em] text-panelGood">
                  Active
                </span>
              ) : null}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {definition.suggestedPrompts.map((prompt) => (
                <span key={prompt} className="rounded-full border border-panelBorder/70 px-3 py-1 text-[11px] leading-5 text-panelMuted">
                  {prompt}
                </span>
              ))}
            </div>

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => onApply(profile)}
                aria-label={`Apply ${definition.title} profile`}
                className="rounded-full bg-panelAccent px-4 py-2 text-xs font-semibold text-slate-950"
              >
                Apply
              </button>
              <button
                type="button"
                onClick={() => onCustomize(profile)}
                aria-label={`Apply and customize ${definition.title} profile`}
                className="rounded-full border border-panelBorder px-4 py-2 text-xs font-semibold text-panelText"
              >
                Customize
              </button>
            </div>
          </motion.article>
        );
      })}
    </section>
  );
}
