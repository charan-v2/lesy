import { defineConfig } from "vite";
export default defineConfig({
  define: {
    "import.meta.env.LESY_PREVIEW": JSON.stringify(
      process.env.VERCEL_ENV === "preview",
    ),
  },
});
