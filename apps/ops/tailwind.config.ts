import type { Config } from "tailwindcss";
import { baseConfig as base } from "@brandstack/config/tailwind.config.base";

const config: Config = {
  ...base,
  content: ["./src/**/*.{ts,tsx}"],
};

export default config;
