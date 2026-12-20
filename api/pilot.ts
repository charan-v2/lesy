import { withDatabase } from "../server/database.ts";
import { inWindow } from "../server/mode.ts";
import { pilot } from "../server/pilot.ts";
import { fail } from "../server/selection.ts";

// A dedicated non-owner role via the Supabase transaction pooler. Each
// statement autocommits. Connect lazily, only after remote identity checks.
export default {
  async fetch(req: Request) {
    if (!inWindow(process.env, req)) return fail(404);
    if (req.method !== "POST") return fail(405);
    return withDatabase(
      process.env.LESY_PILOT_DATABASE_URL,
      "lesy_pilot",
      (db) => pilot(req, process.env, db, fetch),
    );
  },
};
