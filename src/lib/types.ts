export type Gender = "men" | "women" | "unisex";

export interface ProductCardData {
  id: string;
  slug: string;
  name: string;
  gender: Gender;
  collections: string[];        // collection slugs (many-to-many)
  style: string | null;
  color: string | null;
  badge: string | null;
  pricePaise: number;
  comparePaise: number | null;
  isFeatured: boolean;
  isNew: boolean;
  cardImage: string;
  hoverImage: string;
  status?: "draft" | "published" | "archived";
}

export interface VariantData { id: string; size: string; inStock: boolean }

export interface ProductDetail extends ProductCardData {
  description: string | null;
  material: string | null;
  occasion: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  paymentPolicy: "both" | "cod_only" | "online_only" | "none" | null;
  returnExchangePolicy: "both" | "returns_only" | "exchanges_only" | "none" | null;
  shippingPolicy: "available" | "unavailable" | null;
  attributes: { key: string; value: string }[];
  images: string[];             // gallery order: card image first, then remaining by position
  variants: VariantData[];
}

export interface CollectionData { id: string; slug: string; name: string; description: string | null; kind: "category" | "collection" }

export interface CartLine {
  variantId: string; productId: string; slug: string; name: string; color: string | null;
  size: string; image: string; quantity: number; unitPaise: number;
}
export interface CartState { items: CartLine[]; subtotalPaise: number; wishlist: string[] }

export type PublicSettings = Record<string, unknown>;

export interface NavItem { label: string; href: string; group: string | null }
export interface ArticleCard { slug: string; title: string; listTitle: string; kicker: string | null; cover: string | null; coverAlt: string; excerpt?: string | null; author?: string | null; publishedAt?: string | null; readMinutes?: number }