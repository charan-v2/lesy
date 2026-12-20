import { validate } from "../src/help.ts";
import { demo } from "./demo.ts";
import { headers, fail, selection } from "./selection.ts";

export async function respond(req: Request, mode: "demo" | "preview" | "off") {
  if (mode === "off") return fail(404);
  const q = await selection(req, mode);
  if (q instanceof Response) return q;
  try {
    const answer = demo(q);
    return answer ? Response.json(validate(q, answer), { headers }) : fail(422);
  } catch {
    return fail(502);
  }
}
