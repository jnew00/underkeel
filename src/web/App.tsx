import { Attribution } from "./Attribution.tsx";
import { Home } from "./Home.tsx";
import { MethodPage } from "./MethodPage.tsx";
import { Link, useLocation } from "./router.tsx";
import { SearchBox } from "./SearchBox.tsx";
import { SearchPage } from "./SearchPage.tsx";
import { TokenPage } from "./TokenPage.tsx";
import { WalletPage } from "./WalletPage.tsx";

export function App() {
  const url = useLocation();
  const token = url.pathname.match(/^\/token\/([^/]+)\/?$/);
  const wallet = url.pathname.match(/^\/wallet(?:\/([^/]+))?\/?$/);
  const q = url.pathname === "/search" ? (url.searchParams.get("q") ?? "").trim() : "";

  let page;
  if (token) {
    const id = decodeURIComponent(token[1]);
    page = <TokenPage key={id} id={id} search={url.searchParams} />;
  } else if (wallet) {
    const address = wallet[1] ? decodeURIComponent(wallet[1]) : "";
    page = <WalletPage key={address} address={address} search={url.searchParams} />;
  } else if (url.pathname === "/search") page = <SearchPage key={q} q={q} />;
  else if (url.pathname === "/method") page = <MethodPage search={url.searchParams} />;
  else if (url.pathname === "/") page = <Home />;
  else page = <p>Page not found.</p>;

  return (
    <>
      <header>
        <nav>
          <Link to="/">Last Venue Standing</Link> <Link to="/wallet">Wallet</Link> <Link to="/method">Method</Link>
        </nav>
        <SearchBox key={q} initial={q} />
      </header>
      <main>{page}</main>
      <footer>
        <Attribution />
      </footer>
    </>
  );
}
