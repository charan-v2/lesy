import { respond } from "../server/endpoint.ts";
import { isPreview } from "../server/mode.ts";

export default {
  fetch(request: Request) {
    return respond(request, isPreview(process.env) ? "preview" : "off");
  },
};
