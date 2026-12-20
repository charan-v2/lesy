import { defineConfig } from "vite";
import { isPreview, practiceConfig } from "./server/mode.ts";

export default defineConfig({
  define: {
    "import.meta.env.LESY_PILOT": JSON.stringify(practiceConfig(process.env)),
    "import.meta.env.LESY_HELP": JSON.stringify(
      isPreview(process.env)
        ? "preview"
        : !process.env.VERCEL &&
            !process.env.VERCEL_ENV &&
            process.env.LESY_MODE === "demo"
          ? "demo"
          : "off",
    ),
  },
});
