import { useState, type FormEvent } from "react";
import { MAX_QUERY } from "../lib/search.ts";
import { navigate } from "./router.tsx";

export function SearchBox({ initial, big = false }: { initial: string; big?: boolean }) {
  const [q, setQ] = useState(initial);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const query = q.trim();
    if (query) navigate(`/search?q=${encodeURIComponent(query)}`);
  };
  return (
    <form className={big ? "search big" : "search"} role="search" onSubmit={submit}>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Name, ticker or Solana mint"
        aria-label="Token name, ticker or Solana mint address"
        maxLength={MAX_QUERY}
      />
      <button type="submit">Search</button>
    </form>
  );
}
