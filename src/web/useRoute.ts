import { useEffect, useState } from "react";

export type Route =
  | { page: "list" }
  | { page: "exercise"; id: string }
  | { page: "review"; id: string }
  | { page: "admin" }
  | { page: "help" }
  | { page: "about" };

/** 用網址的 # 切換頁面：#/、#/ex/<id>、#/ex/<id>/review、#/admin、#/help、#/about */
export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "ex" && parts[1]) {
    return parts[2] === "review" ? { page: "review", id: parts[1] } : { page: "exercise", id: parts[1] };
  }
  if (parts[0] === "admin" && parts.length === 1) return { page: "admin" };
  if (parts[0] === "help" && parts.length === 1) return { page: "help" };
  if (parts[0] === "about" && parts.length === 1) return { page: "about" };
  return { page: "list" };
}

export function hrefFor(route: Route): string {
  switch (route.page) {
    case "list":
      return "#/";
    case "exercise":
      return `#/ex/${encodeURIComponent(route.id)}`;
    case "review":
      return `#/ex/${encodeURIComponent(route.id)}/review`;
    case "admin":
      return "#/admin";
    case "help":
      return "#/help";
    case "about":
      return "#/about";
  }
}

export function navigate(route: Route): void {
  window.location.hash = hrefFor(route);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      setRoute(parseRoute(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}
