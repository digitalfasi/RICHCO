import { imageUrl } from "@/lib/assets";

/**
 * Plain <img> on purpose: the approved V23 CSS (object-fit: contain + padding) targets raw img elements.
 * Images are lazy by default (offscreen and display:none variants — e.g. the desktop-only hero on a phone — are never downloaded).
 * `priority` marks above-the-fold images (hero, logo, product primary) as eager + high fetch priority.
 */
export function Img({ name, alt, priority = false, ...rest }: { name: string; alt: string; priority?: boolean } & Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src" | "alt">) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={imageUrl(name)} alt={alt} loading={priority ? "eager" : "lazy"} decoding="async" {...(priority ? { fetchPriority: "high" as const } : {})} {...rest} />;
}