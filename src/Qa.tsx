import { useState } from "react";
import { qaEmail, qaPassage, qaSelection } from "./operatorIdentity";
import { Account, useAccount } from "./account";
import { SelectionHelp } from "./SelectionHelp";

export function Qa() {
  const { auth, session, busy } = useAccount();
  const [whole, setWhole] = useState(false);
  const [note, setNote] = useState("");
  if (!auth) return <p>QA unavailable</p>;
  if (!session)
    return (
      <form
        style={{ padding: 24 }}
        onSubmit={async (e) => {
          e.preventDefault();
          const field = e.currentTarget.querySelector("input")!;
          const password = field.value;
          field.value = "";
          setNote("Signing in…");
          try {
            const { error } = await auth.signInWithPassword({
              email: qaEmail,
              password,
            });
            if (error) throw Error();
            setNote("");
          } catch {
            setNote("Sign-in failed.");
          }
        }}
      >
        <p>{qaEmail}</p>
        <label>
          Operator password
          <input type="password" required autoComplete="off" />
        </label>
        <button disabled={note === "Signing in…"}>Sign in for sample</button>
        <p role="status">{note}</p>
      </form>
    );
  return (
    <section
      style={{
        padding: 20,
        maxWidth: 600,
        margin: "auto",
        height: "100dvh",
        overflow: "auto",
      }}
    >
      <h1>German quality check · v4</h1>
      <p lang="de">
        Er <mark>stieg</mark> in den Zug ein.
      </p>
      <p>
        One deliberate lookup. Check the saved paragraph after the word loads.
      </p>
      <button
        disabled={!!busy}
        className="primary"
        onClick={() => setWhole(!whole)}
      >
        {whole ? "Show word" : "Show paragraph"}
      </button>
      <SelectionHelp
        key={String(whole)}
        bookId="qa-quality-v4"
        selection={{
          passage: qaPassage,
          ...qaSelection,
          whole,
          sentence: { start: 0, end: qaPassage.text.length },
        }}
        dictionaryFirst={false}
      />
      <Account />
    </section>
  );
}
