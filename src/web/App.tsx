import { Attribution } from "./Attribution.tsx";
import { Home } from "./Home.tsx";
import { Link, useLocation } from "./router.tsx";
import { SearchBox } from "./SearchBox.tsx";
import { SearchPage } from "./SearchPage.tsx";
import { TokenPage } from "./TokenPage.tsx";

export function App() {
  const url = useLocation();
  const token = url.pathname.match(/^\/token\/([^/]+)\/?$/);
  const q = url.pathname === "/search" ? (url.searchParams.get("q") ?? "").trim() : "";

  let page;
  if (token) {
    const id = decodeURIComponent(token[1]);
    page = <TokenPage key={id} id={id} search={url.searchParams} />;
  } else if (url.pathname === "/search") page = <SearchPage key={q} q={q} />;
  else if (url.pathname === "/") page = <Home />;
  else page = <p>Page not found.</p>;

  return (
    <>
      <header>
        <Link to="/">Last Venue Standing</Link>
        <SearchBox key={q} initial={q} />
      </header>
      <main>{page}</main>
      <footer>
        <Attribution />
      </footer>
    </>
  );
}
