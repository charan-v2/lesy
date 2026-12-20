import { defineConfig } from "vite";
import { isPreview, practiceConfig } from "./server/mode.ts";

export default defineConfig({
  define: {
    "import.meta.env.LESY_PILOT": JSON.stringify(practiceConfig(process.env)),
    "import.meta.env.LESY_STAGING": JSON.stringify(isPreview(process.env)),
  },
});
