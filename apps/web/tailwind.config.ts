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
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
