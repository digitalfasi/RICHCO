/** Built-in shop scopes; any published collection slug is also a valid scope (CMS-managed). */
export const BASE_SCOPES = ["all", "men", "women", "new"] as const;
const LABELS: Record<string, string> = { men: "Men", women: "Women", new: "New arrivals", all: "All footwear" };
export const scopeTitle = (scope: string, collectionName?: string): string => collectionName ?? LABELS[scope] ?? "All footwear";