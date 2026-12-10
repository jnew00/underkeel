// Path + query routing on the History API. Every view state lives in the URL.
import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from "react";

function subscribe(onChange: () => void) {
  addEventListener("popstate", onChange);
  return () => removeEventListener("popstate", onChange);
}

const current = () => location.pathname + location.search;

/** The tab title of every page that has none of its own. */
export const SITE_TITLE = "Underkeel: exit liquidity for what you hold";

export function useLocation(): URL {
  return new URL(useSyncExternalStore(subscribe, current), location.origin);
}

export function navigate(to: string, { replace = false } = {}) {
  const from = location.pathname;
  if (replace) history.replaceState(null, "", to);
  else history.pushState(null, "", to);
  dispatchEvent(new PopStateEvent("popstate"));
  // A new page opens at its top with focus on its title, as a page load would; a change of view (?ko=, ?sell=) keeps both.
  if (!replace && location.pathname !== from) {
    requestAnimationFrame(() => {
      scrollTo(0, 0);
      const main = document.querySelector("main");
      const h1 = main?.querySelector("h1");
      if (h1) h1.tabIndex = -1;
      (h1 ?? main)?.focus({ preventScroll: true });
    });
  }
}

type LinkProps = { to: string; children: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick">;

export function Link({ to, children, ...rest }: LinkProps) {
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(to);
  };
  return (
    <a href={to} onClick={onClick} {...rest}>
      {children}
    </a>
  );
}
