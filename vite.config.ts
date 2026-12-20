import { defineConfig } from "vite";
import { isPreview, practiceConfig, friendsConfig } from "./server/mode.ts";

export default defineConfig({
  define: {
    "import.meta.env.LESY_FRIENDS": JSON.stringify(friendsConfig(process.env)),
    "import.meta.env.LESY_PILOT": JSON.stringify(practiceConfig(process.env)),
    "import.meta.env.LESY_STAGING": JSON.stringify(isPreview(process.env)),
  },
});
