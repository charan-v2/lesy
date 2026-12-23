/// <reference types="node" />
import { serve } from "../server/service.ts";
export default {
  fetch(req: Request) {
    return serve(req, process.env);
  },
};
