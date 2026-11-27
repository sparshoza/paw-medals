import { Screen } from "./Screen";
import { ROUTE_TITLES, type RoutePattern } from "./routeTitles";

/** A heading-only screen so every route in the map exists and typed hrefs compile. */
export function StubScreen({ route, ground = "light" }: { route: RoutePattern; ground?: "light" | "navy" }) {
  return <Screen ground={ground} title={ROUTE_TITLES[route]}>{null}</Screen>;
}
