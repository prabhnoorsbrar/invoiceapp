import daisyui from "daisyui";

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      screens: {
        // A phone held sideways: too short for a pinned header on top of the bottom nav.
        short: { raw: "(max-height: 480px) and (max-width: 767px)" },
      },
    },
  },
  plugins: [
    daisyui({
      themes: ["business"],
    }),
  ],
};
