import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./sidepanel.html", "./src/sidepanel/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        panelBg: "rgb(var(--panel-bg) / <alpha-value>)",
        panelCard: "rgb(var(--panel-card) / <alpha-value>)",
        panelBorder: "rgb(var(--panel-border) / <alpha-value>)",
        panelText: "rgb(var(--panel-text) / <alpha-value>)",
        panelMuted: "rgb(var(--panel-muted) / <alpha-value>)",
        panelAccent: "rgb(var(--panel-accent) / <alpha-value>)",
        panelGood: "rgb(var(--panel-good) / <alpha-value>)",
        panelWarn: "rgb(var(--panel-warn) / <alpha-value>)",
        panelDanger: "rgb(var(--panel-danger) / <alpha-value>)"
      },
      boxShadow: {
        soft: "var(--panel-shadow-soft)"
      }
    }
  },
  plugins: []
};

export default config;
