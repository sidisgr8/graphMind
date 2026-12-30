import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        serif: ["Source Serif 4", "Georgia", "serif"],
        mono: ["IBM Plex Mono", "ui-monospace", "monospace"],
      },
      colors: {
        paper: "#FAF9F7",
        surface: "#FFFFFF",
        ink: {
          DEFAULT: "#131820",
          muted: "#525D6E",
          subtle: "#7A8494",
        },
        line: "#E4E2DC",
        accent: {
          DEFAULT: "#1C3D5A",
          hover: "#153048",
          soft: "#EDF2F7",
        },
        teal: {
          DEFAULT: "#1E6B6B",
          soft: "#EBF4F4",
          bright: "#5CB3B3",
        },
        "graph-node": "#E8F1F4",
        "amber-ink": "#92400E",
        "amber-soft": "#FEF3C7",
        "red-ink": "#B91C1C",
      },
      boxShadow: {
        hairline: "0 1px 2px rgba(19, 24, 32, 0.04)",
        elevated: "0 18px 40px -18px rgba(19, 24, 32, 0.22), 0 4px 12px -4px rgba(19, 24, 32, 0.08)",
      },
    },
  },
  plugins: [],
} satisfies Config;
