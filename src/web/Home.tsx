import { Link } from "./router.tsx";

// Three shapes, from the trusted view on 4 Dec 2026: spread, leaning on one exchange, held in one pool.
const EXAMPLES = [
  { id: "raydium", shape: "spread across many venues" },
  { id: "pyth-network", shape: "about half on one exchange" },
  { id: "bc-token", shape: "almost all in one Solana pool" },
];

// An unlabelled wallet with ~$7M over ~70 tokens in similar-sized positions (4 Dec 2026): a few
// holdings are larger than the depth left without their top venue, most are not.
const EXAMPLE_WALLET = "2UL8hbNaoErAYNePqgQYPP9yDCDRZGWbzKW4krLqkhNL";

export function Home() {
  return (
    <>
      <h1>Last Venue Standing</h1>
      <p>How much of a Solana token&apos;s ±2% sell depth survives if its biggest venue disappears.</p>
      <p>Search by token name, ticker or Solana mint address, or try one of these:</p>
      <ul>
        {EXAMPLES.map(({ id, shape }) => (
          <li key={id}>
            <Link to={`/token/${id}`}>{id}</Link>: {shape}
          </li>
        ))}
      </ul>
      <p>
        Or <Link to="/wallet">check a wallet</Link>: every holding ranked by how its exit holds up without its top venue.
        Example: <Link to={`/wallet/${EXAMPLE_WALLET}`}>a wallet holding about 70 Solana tokens</Link>.
      </p>
    </>
  );
}
