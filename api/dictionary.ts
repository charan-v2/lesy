/// <reference types="node" />
import { serveDictionary } from "../server/dictionary.ts";

export default {
  fetch(req: Request) {
    return serveDictionary(req, process.env);
  },
};
