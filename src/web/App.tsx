import { Home } from "./Home.tsx";
import { LeaderboardPage } from "./LeaderboardPage.tsx";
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
  // /method was the page's first address; links already shared still open it.
  const help = url.pathname === "/help" || url.pathname === "/method";

  let page;
  if (token) {
    const id = decodeURIComponent(token[1]);
    page = <TokenPage key={id} id={id} search={url.searchParams} />;
  } else if (wallet) {
    const address = wallet[1] ? decodeURIComponent(wallet[1]) : "";
    page = <WalletPage key={address} address={address} search={url.searchParams} />;
  } else if (url.pathname === "/search") page = <SearchPage key={q} q={q} />;
  else if (help) page = <MethodPage search={url.searchParams} />;
  else if (url.pathname === "/leaderboard") page = <LeaderboardPage search={url.searchParams} />;
  else if (url.pathname === "/") page = <Home />;
  else
    page = (
      <div className="sheet solo">
        <p className="state">Page not found.</p>
      </div>
    );

  return (
    <>
      <header className="top">
        <Link to="/" className="brand">
          <img src="/logo.svg" alt="" width="28" height="28" />
          Underkeel
        </Link>
        <nav aria-label="Main">
          <Link to="/leaderboard" aria-current={url.pathname === "/leaderboard" ? "page" : undefined}>
            Leaderboard
          </Link>
          <Link to="/wallet" aria-current={wallet ? "page" : undefined}>
            Wallet
          </Link>
          <Link to="/help" aria-current={help ? "page" : undefined}>
            Help
          </Link>
        </nav>
        {url.pathname !== "/" && <SearchBox key={q} initial={q} />}
      </header>
      {/* Each page shows "Data by Coingecko API" beside its own data. */}
      <main>{page}</main>
    </>
  );
}
