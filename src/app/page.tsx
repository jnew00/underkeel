import Link from "next/link";

// Search (R1) comes later. These link to live token pages.
const EXAMPLES = ["kamino", "raydium", "orca"];

export default function Home() {
  return (
    <>
      <h1>Last Venue Standing</h1>
      <p>How much of a Solana token&apos;s ±2% sell depth survives if its biggest venue disappears.</p>
      <ul>
        {EXAMPLES.map((id) => (
          <li key={id}>
            <Link href={`/token/${id}`}>{id}</Link>
          </li>
        ))}
      </ul>
    </>
  );
}
