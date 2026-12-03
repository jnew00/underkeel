import { Attribution } from "./Attribution.tsx";
import { Home } from "./Home.tsx";
import { Link, useLocation } from "./router.tsx";
import { TokenPage } from "./TokenPage.tsx";

export function App() {
  const url = useLocation();
  const token = url.pathname.match(/^\/token\/([^/]+)\/?$/);

  let page;
  if (token) {
    const id = decodeURIComponent(token[1]);
    page = <TokenPage key={id} id={id} search={url.searchParams} />;
  } else if (url.pathname === "/") page = <Home />;
  else page = <p>Page not found.</p>;

  return (
    <>
      <header>
        <Link to="/">Last Venue Standing</Link>
      </header>
      <main>{page}</main>
      <footer>
        <Attribution />
      </footer>
    </>
  );
}
