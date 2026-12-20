import { useState } from "react";
import { train } from "./practice";
import { PracticePilot } from "./PracticePilot";
import { ParagraphTabs } from "./Companion";
import type { Passage } from "./reader";
import type { practiceConfig } from "../server/mode";

const config: ReturnType<typeof practiceConfig> = import.meta.env.LESY_PILOT;
export function SelectionHelp({
  selection,
}: {
  selection: { passage: Passage; start: number; end: number; whole: boolean };
}) {
  const { passage, whole, start, end } = selection;
  const [tab, setTab] = useState("Vocabulary");
  const [pilot, showPilot] = useState(false);
  const enabled =
    config &&
    location.origin === config.origin &&
    Date.now() >= config.start &&
    Date.now() < config.end;
  const eligible =
    enabled && passage.text === train && (whole || (start === 3 && end === 8));
  if (pilot && eligible && config)
    return (
      <PracticePilot
        config={config}
        q={{ paragraph: train, selection: whole ? null : { start: 3, end: 8 } }}
        tab={tab}
        back={() => showPilot(false)}
      />
    );
  const status = eligible ? (
    <button onClick={() => showPilot(true)}>OpenRouter pilot</button>
  ) : (
    <div className="notice">
      {enabled
        ? "Live help is unavailable for this selection."
        : "Live help isn’t enabled here."}
    </div>
  );
  return whole ? (
    <ParagraphTabs tab={tab} setTab={setTab}>
      {status}
      <details className="original">
        <summary>Original paragraph</summary>
        <p lang="de">{passage.text}</p>
      </details>
    </ParagraphTabs>
  ) : (
    <div className="content">
      <p className="excerpt" lang="de">
        {passage.text.slice(start, end)}
      </p>
      {status}
    </div>
  );
}
