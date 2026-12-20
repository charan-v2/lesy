import { withDatabase } from "../server/database.ts";
import { friends } from "../server/friends.ts";
import { inFriendsWindow } from "../server/mode.ts";
import { fail } from "../server/selection.ts";
export default {
  async fetch(req: Request) {
    if (!inFriendsWindow(process.env, req)) return fail(404);
    return withDatabase(
      process.env.LESY_FRIENDS_DATABASE_URL,
      "lesy_friends",
      (db) => friends(req, process.env, db, fetch),
    );
  },
};
