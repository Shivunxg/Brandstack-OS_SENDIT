import type { Config } from "tailwindcss";
import { baseConfig } from "@brandstack/config/tailwind.config.base";

export default {
  ...baseConfig,
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
  ],
} satisfies Config;
