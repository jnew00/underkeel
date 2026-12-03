import { Link } from "./router.tsx";

const EXAMPLES = ["kamino", "raydium", "orca"];

export function Home() {
  return (
    <>
      <h1>Last Venue Standing</h1>
      <p>How much of a Solana token&apos;s ±2% sell depth survives if its biggest venue disappears.</p>
      <p>Search by token name, ticker or Solana mint address, or try one of these:</p>
      <ul>
        {EXAMPLES.map((id) => (
          <li key={id}>
            <Link to={`/token/${id}`}>{id}</Link>
          </li>
        ))}
      </ul>
      <p>
        Or <Link to="/wallet">check a wallet</Link>: every holding ranked by how its exit holds up without its top venue.
      </p>
    </>
  );
}
