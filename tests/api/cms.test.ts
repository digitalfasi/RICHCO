// CMS acceptance + security tests against a RUNNING app + local Supabase.  npm run test:api
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ANON, APP, PNG_1PX, SUPABASE, USERS, api, ensureUsers, service, sessionCookies, token } from "./helpers";

let admin: ReturnType<typeof api>, staff: ReturnType<typeof api>, customer: ReturnType<typeof api>, anon: ReturnType<typeof api>;
let formalId: string;
const SLUG = "qa-test-boot";

const snapshot = async () => {
  const [p, s, pg] = await Promise.all([
    service.from("products").select("id,slug,name,price_paise,description,status,version,updated_at").not("slug", "like", "qa-%").order("slug"),
    service.from("settings").select("key,value,updated_at").order("key"),
    service.from("pages").select("slug,version,sections").not("slug", "like", "qa-%").order("slug"),
  ]);
  return JSON.stringify([p.data, s.data, pg.data]);
};

beforeAll(async () => {
  await ensureUsers();
  admin = api(await token(USERS.admin)); staff = api(await token(USERS.staff)); customer = api(await token(USERS.customer)); anon = api();
  formalId = (await service.from("collections").select("id").eq("slug", "formal").single()).data!.id;
});

afterAll(async () => {
  await service.from("products").delete().like("slug", "qa-%");
  await service.from("pages").delete().like("slug", "qa-%");
  await service.from("journal_articles").delete().like("slug", "qa-%");
  await service.from("banners").delete().like("message", "QA %");
  await service.from("navigation_items").delete().like("label", "QA %");
  await service.from("collections").delete().like("slug", "qa-%");
  const staffId = (await service.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === USERS.staff)?.id ?? "";
  const { data } = await service.from("media_assets").select("bucket,path").eq("created_by", staffId);   // only uploads made by this test run's staff user
  for (const m of data ?? []) { await service.storage.from(m.bucket).remove([m.path]); await service.from("media_assets").delete().eq("bucket", m.bucket).eq("path", m.path); }
});

const product = (over: Record<string, unknown> = {}) => ({
  slug: SLUG, name: "QA Test Boot", gender: "men", style: "Boot", color: "Black", badge: null, description: "First description.", material: "Leather", occasion: null,
  price_paise: 599900, is_featured: false, is_new_arrival: true, sort_order: 99,
  collection_ids: [formalId],
  images: [{ storage_path: "the-oxford-view-1.jpg", alt_text: "front", is_hero: true, is_card: true }, { storage_path: "the-oxford-view-2.jpg", alt_text: "side", is_hover: true }],
  variants: [{ size_label: "7", sku: "QATEST-7", quantity: 3 }, { size_label: "8", sku: "QATEST-8", quantity: 0 }],
  ...over,
});
const listed = async () => ((await anon("/api/products?pageSize=60")).body.products as { slug: string }[]).map((p) => p.slug);

describe("authorization", () => {
  it("rejects unauthenticated, guest and customer callers on every admin endpoint", async () => {
    for (const path of ["/api/admin/products", "/api/admin/settings", "/api/admin/content/pages"]) {
      expect((await anon(path)).status, path).toBe(401);
      expect((await customer(path)).status, path).toBe(403);
    }
    expect((await customer("/api/admin/products", { method: "POST", json: product() })).status).toBe(403);
    expect((await anon("/api/preview?path=/")).status).toBe(401);
  });

  it("customers cannot write catalogue/content tables directly through PostgREST either (RLS)", async () => {
    const t = await token(USERS.customer);
    const r = await fetch(`${SUPABASE}/rest/v1/products?slug=eq.the-oxford`, { method: "PATCH", headers: { apikey: ANON, authorization: `Bearer ${t}`, "content-type": "application/json", prefer: "return=representation" }, body: JSON.stringify({ price_paise: 1 }) });
    expect(await r.json()).toEqual([]);   // RLS filters the row: nothing updated
    const price = (await service.from("products").select("price_paise").eq("slug", "the-oxford").single()).data!.price_paise;
    expect(price).toBe(899900);
  });

  it("staff cannot manage roles or archive demo data; admin-only operations return 403", async () => {
    expect((await staff("/api/admin/demo-archive", { method: "POST", json: {} })).status).toBe(403);
    const t = await token(USERS.staff);
    const r = await fetch(`${SUPABASE}/rest/v1/user_roles`, { method: "POST", headers: { apikey: ANON, authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify({ user_id: (await service.from("user_roles").select("user_id").limit(1).single()).data!.user_id, role: "admin" }) });
    expect(r.status).toBe(403);
  });

  it("staff may edit whitelisted settings but not shipping/GST/returns; admin may, with validation", async () => {
    expect((await staff("/api/admin/settings", { method: "PUT", json: { key: "contact.hours", value: "Mon–Fri · 9–5" } })).status).toBe(200);
    expect((await staff("/api/admin/settings", { method: "PUT", json: { key: "shipping.free_threshold_paise", value: 500000 } })).status).toBe(403);
    expect((await staff("/api/admin/settings", { method: "PUT", json: { key: "tax.gst_rate_percent", value: 18 } })).status).toBe(403);
    expect((await admin("/api/admin/settings", { method: "PUT", json: { key: "tax.gst_rate_percent", value: "abc" } })).status).toBe(422);
    expect((await admin("/api/admin/settings", { method: "PUT", json: { key: "shipping.flat_fee_paise", value: -5 } })).status).toBe(422);
    const ok = await admin("/api/admin/settings", { method: "PUT", json: { key: "shipping.free_threshold_paise", value: 750000 } });
    expect(ok.status).toBe(200);
    // restore the demo state (unconfirmed = null)
    expect((await admin("/api/admin/settings", { method: "PUT", json: { key: "shipping.free_threshold_paise", value: null } })).status).toBe(200);
    await admin("/api/admin/settings", { method: "PUT", json: { key: "contact.hours", value: "Mon–Sat · 10:00–18:00" } });
  });
});

describe("product lifecycle (CMS acceptance)", () => {
  let id: string, version: number, before: string;

  it("1-2. creates a brand-new product in Supabase as a DRAFT", async () => {
    before = await snapshot();
    const r = await staff("/api/admin/products", { method: "POST", json: product() });
    expect(r.status).toBe(201);
    id = r.body.id; version = r.body.version;
    const row = (await service.from("products").select("status,is_demo").eq("id", id).single()).data!;
    expect(row).toEqual({ status: "draft", is_demo: false });
  });

  it("drafts are invisible to the public (list, page, search, sitemap)", async () => {
    expect(await listed()).not.toContain(SLUG);
    expect((await anon(`/product/${SLUG}`)).status).toBe(404);
    expect((await anon("/api/products?q=qa%20test")).body.total).toBe(0);
    expect((await anon("/sitemap.xml")).text).not.toContain(SLUG);
  });

  it("3. publish is validated (cannot publish without images/variants/collections)", async () => {
    const bare = await staff("/api/admin/products", { method: "POST", json: product({ slug: "qa-bare", images: [], variants: [], collection_ids: [] }) });
    const r = await staff(`/api/admin/products/${bare.body.id}/status`, { method: "POST", json: { status: "published", version: bare.body.version } });
    expect(r.status).toBe(422);
    expect(r.body.error).toMatch(/publish_requirements: missing .*images.*variants.*collections/);
  });

  it("3-4. publishes it and it appears on the correct collection, shop, search and sitemap", async () => {
    const r = await staff(`/api/admin/products/${id}/status`, { method: "POST", json: { status: "published", version } });
    expect(r.status).toBe(200); version = r.body.version;
    expect(await listed()).toContain(SLUG);
    expect((await anon("/api/products?collection=formal&pageSize=60")).body.products.map((p: { slug: string }) => p.slug)).toContain(SLUG);
    expect((await anon("/api/products?collection=casual&pageSize=60")).body.products.map((p: { slug: string }) => p.slug)).not.toContain(SLUG);
    const page = await anon(`/product/${SLUG}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain("QA Test Boot");
    expect(page.text).toContain("5,999");
    expect((await anon("/shop/formal")).text).toContain("QA Test Boot");
    expect((await anon("/api/products?q=qa%20test")).body.total).toBe(1);
    expect((await anon("/sitemap.xml")).text).toContain(`/product/${SLUG}`);
  });

  it("5-6. price/description edits show on the storefront; stale edits are rejected (optimistic lock)", async () => {
    const r = await staff(`/api/admin/products/${id}`, { method: "PUT", json: { ...product({ price_paise: 649900, compare_at_price_paise: 799900, description: "Second description." }), version } });
    expect(r.status).toBe(200);
    const stale = await staff(`/api/admin/products/${id}`, { method: "PUT", json: { ...product({ price_paise: 1 }), version } });   // old version
    expect(stale.status).toBe(409);
    expect(stale.body.error).toBe("stale_version");
    version = r.body.version;
    const page = (await anon(`/product/${SLUG}`)).text;
    expect(page).toContain("6,499"); expect(page).toContain("7,999"); expect(page).toContain("Second description.");
    expect(page).not.toContain("5,999");
  });

  it("7. replaces images (validated upload -> reference in product), storefront serves the new image", async () => {
    const bad = new FormData(); bad.set("bucket", "product-images"); bad.set("file", new File(["not an image"], "x.png", { type: "image/png" }));
    expect((await staffRaw("/api/admin/media", bad)).status).toBe(415);
    const form = new FormData(); form.set("bucket", "product-images"); form.set("alt", "new front"); form.set("file", new File([PNG_1PX], "x.png", { type: "image/png" }));
    const up = await staffRaw("/api/admin/media", form);
    expect(up.status).toBe(201);
    const path = up.body.path as string;
    expect((await fetch(`${SUPABASE}/storage/v1/object/public/product-images/${path}`)).status).toBe(200);
    const r = await staff(`/api/admin/products/${id}`, { method: "PUT", json: { ...product({ price_paise: 649900, compare_at_price_paise: 799900, description: "Second description.", images: [{ storage_path: path, alt_text: "new front", is_hero: true, is_card: true, is_hover: true }, { storage_path: "the-oxford-view-3.jpg", alt_text: "extra" }] }), version } });
    expect(r.status).toBe(200); version = r.body.version;
    const html = (await anon(`/product/${SLUG}`)).text;
    expect(html).toContain(path);
    const imgs = (await service.from("product_images").select("storage_path,position,is_hero").eq("product_id", id).order("position")).data!;
    expect(imgs.map((i) => i.storage_path)).toEqual([path, "the-oxford-view-3.jpg"]);
    expect(imgs[0].is_hero).toBe(true);
  });

  it("8. updates sizes + inventory; availability and cart honour them", async () => {
    const r = await staff(`/api/admin/products/${id}`, { method: "PUT", json: { ...product({ price_paise: 649900, compare_at_price_paise: 799900, description: "Second description.", images: undefined, variants: [{ size_label: "8", sku: "QATEST-8", quantity: 2 }, { size_label: "9", sku: "QATEST-9", quantity: 5 }] }), version } });
    expect(r.status).toBe(200); version = r.body.version;
    const v = (await service.from("product_variants").select("size_label,is_active,inventory(quantity)").eq("product_id", id).order("size_label")).data!;
    expect(v.map((x) => [x.size_label, x.is_active])).toEqual([["7", false], ["8", true], ["9", true]]);   // omitted size deactivated, not deleted
    const q = Object.fromEntries(v.map((x) => [x.size_label, (x.inventory as unknown as { quantity: number })?.quantity]));
    expect(q).toMatchObject({ "8": 2, "9": 5 });
    expect((await service.from("inventory_adjustments").select("reason").eq("reason", "admin product save")).data!.length).toBeGreaterThan(0);
    const adj = await staff("/api/admin/inventory", { method: "POST", json: { variantId: (await service.from("product_variants").select("id").eq("sku", "QATEST-9").single()).data!.id, delta: -2, reason: "QA correction" } });
    expect(adj.body.quantity).toBe(3);
    const bad = await staff("/api/admin/inventory", { method: "POST", json: { variantId: (await service.from("product_variants").select("id").eq("sku", "QATEST-9").single()).data!.id, delta: -50, reason: "oversell" } });
    expect(bad.status).toBe(422);
    const guest = await fetch(`${APP}/api/cart/items`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ variantId: (await service.from("product_variants").select("id").eq("sku", "QATEST-9").single()).data!.id, quantity: 4, mode: "add" }) });
    expect(guest.status).toBe(409);   // only 3 left
  });

  it("9. unpublish removes it from every public surface", async () => {
    const r = await staff(`/api/admin/products/${id}/status`, { method: "POST", json: { status: "draft", version } });
    expect(r.status).toBe(200);
    expect(await listed()).not.toContain(SLUG);
    expect((await anon(`/product/${SLUG}`)).status).toBe(404);
    expect((await anon("/shop/formal")).text).not.toContain("QA Test Boot");
    expect((await anon("/api/products?q=qa%20test")).body.total).toBe(0);
    expect((await anon("/sitemap.xml")).text).not.toContain(SLUG);
    // the variant can no longer be added to a cart
    const guest = await fetch(`${APP}/api/cart/items`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ variantId: (await service.from("product_variants").select("id").eq("sku", "QATEST-9").single()).data!.id, quantity: 1, mode: "add" }) });
    expect(guest.status).toBe(409);
  });

  it("10. no existing product, setting or page was modified by the whole lifecycle", async () => {
    expect(await snapshot()).toBe(before);
  });

  it("validates input: bad slug, zero price, duplicate SKU, two hero images", async () => {
    expect((await staff("/api/admin/products", { method: "POST", json: product({ slug: "Bad Slug" }) })).status).toBe(422);
    expect((await staff("/api/admin/products", { method: "POST", json: product({ slug: "qa-zero", price_paise: 0 }) })).status).toBe(422);
    expect((await staff("/api/admin/products", { method: "POST", json: product({ slug: "qa-dupe", variants: [{ size_label: "7", sku: "QATEST-7" }] }) })).status).toBe(409);
    expect((await staff("/api/admin/products", { method: "POST", json: product({ slug: "qa-twohero", images: [{ storage_path: "a.jpg", is_hero: true }, { storage_path: "b.jpg", is_hero: true }] }) })).status).toBe(422);
  });
});

async function staffRaw(path: string, form: FormData) {
  const res = await fetch(APP + path, { method: "POST", headers: { authorization: `Bearer ${await token(USERS.staff)}` }, body: form });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

describe("site content (pages, journal, banners, navigation)", () => {
  it("page: draft is not public until published; invalid sections are rejected; publish is atomic", async () => {
    const c = await staff("/api/admin/content/pages", { method: "POST", json: { slug: "qa-landing", title: "QA Landing", sections: [{ type: "title_block", kicker: "QA / ONE", title: "Live title" }] } });
    expect(c.status).toBe(201);
    expect((await anon("/qa-landing")).status).toBe(404);                                   // draft
    const r = await staff(`/api/admin/content/pages/${c.body.id}/status`, { method: "POST", json: { status: "published", version: c.body.version } });
    expect(r.status).toBe(200);
    expect((await anon("/qa-landing")).text).toContain("Live title");
    const bad = await staff(`/api/admin/content/pages/${c.body.id}`, { method: "PUT", json: { version: r.body.version, draft: { sections: [{ type: "evil_widget" }] } } });
    expect(bad.status).toBe(422);
    const evilHref = await staff(`/api/admin/content/pages/${c.body.id}`, { method: "PUT", json: { version: r.body.version, draft: { sections: [{ type: "page_hero", kicker: "k", title: "t", intro: "i", image: "../../etc", alt: "a" }] } } });
    expect(evilHref.status).toBe(422);
    const d = await staff(`/api/admin/content/pages/${c.body.id}`, { method: "PUT", json: { version: r.body.version, draft: { title: "QA Landing 2", sections: [{ type: "title_block", kicker: "QA / ONE", title: "Draft title" }] } } });
    expect(d.status).toBe(200);
    expect((await anon("/qa-landing")).text).toContain("Live title");                       // live unchanged
    expect((await anon("/qa-landing")).text).not.toContain("Draft title");
    const pub = await staff(`/api/admin/content/pages/${c.body.id}/publish`, { method: "POST", json: { version: d.body.version } });
    expect(pub.status).toBe(200);
    expect((await anon("/qa-landing")).text).toContain("Draft title");
    expect((await service.from("content_drafts").select("entity_id").eq("entity_id", c.body.id)).data).toHaveLength(0);   // draft consumed by publish
    // a second editor saves a new draft; publishing with the first editor's (now stale) version is refused
    const d2 = await staff(`/api/admin/content/pages/${c.body.id}`, { method: "PUT", json: { version: pub.body.version, draft: { title: "Another edit" } } });
    expect(d2.status).toBe(200);
    const stale = await staff(`/api/admin/content/pages/${c.body.id}/publish`, { method: "POST", json: { version: pub.body.version } });
    expect(stale.status).toBe(409);
    pub.body.version = d2.body.version;
    // unpublish -> 404 again
    const un = await staff(`/api/admin/content/pages/${c.body.id}/status`, { method: "POST", json: { status: "draft", version: pub.body.version } });
    expect(un.status).toBe(200);
    expect((await anon("/qa-landing")).status).toBe(404);
  });

  it("the database itself rejects invalid sections written directly with a staff token", async () => {
    const t = await token(USERS.staff);
    const r = await fetch(`${SUPABASE}/rest/v1/pages`, { method: "POST", headers: { apikey: ANON, authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify({ slug: "qa-direct", title: "x", sections: [{ type: "script_injection" }] }) });
    expect(r.status).toBe(400);
  });

  it("journal Markdown is sanitised: no script, no javascript: links, no raw HTML, no images", async () => {
    const body = "Hello **world**\n\n<script>alert('xss')</script>\n\n<img src=x onerror=alert(1)>\n\n[click](javascript:alert(1)) [ok](https://example.com)\n\n![pic](https://evil.example/p.png)\n\n<iframe src=\"https://evil.example\"></iframe>";
    const c = await staff("/api/admin/content/articles", { method: "POST", json: { slug: "qa-article", title: "QA Article", body_md: body, kicker: "QA" } });
    expect(c.status).toBe(201);
    expect((await anon("/article/qa-article")).status).toBe(404);
    const pub = await staff(`/api/admin/content/articles/${c.body.id}/status`, { method: "POST", json: { status: "published", version: c.body.version } });
    expect(pub.status).toBe(200);
    const html = (await anon("/article/qa-article")).text;
    expect(html).toContain("<strong>world</strong>");
    expect(html).not.toMatch(/<script>alert/i);
    expect(html).not.toMatch(/onerror=/i);
    expect(html).not.toMatch(/<iframe/i);
    expect(html).not.toMatch(/href="javascript:/i);
    expect(html).not.toContain("evil.example/p.png");
    expect(html).toContain('href="https://example.com"');
  });

  it("banners and navigation are CMS-driven (create, show, delete)", async () => {
    const nav = await staff("/api/admin/content/navigation", { method: "POST", json: { menu: "header", label: "QA Link", href: "/qa-landing", position: 9 } });
    expect(nav.status).toBe(201);
    expect((await anon("/")).text).toContain("QA Link");
    expect((await staff("/api/admin/content/navigation", { method: "POST", json: { menu: "header", label: "QA Bad", href: "javascript:alert(1)" } })).status).toBe(422);
    const ban = await staff("/api/admin/content/banners", { method: "POST", json: { placement: "topbar_left", message: "QA Banner message", status: "published", position: 0 } });
    expect(ban.status).toBe(201);
    expect((await anon("/")).text).toContain("QA Banner message");
    expect((await staff(`/api/admin/content/navigation/${nav.body.id}`, { method: "DELETE" })).status).toBe(200);
    expect((await staff(`/api/admin/content/banners/${ban.body.id}`, { method: "DELETE" })).status).toBe(200);
    const home = (await anon("/")).text;
    expect(home).not.toContain("QA Link"); expect(home).not.toContain("QA Banner message");
  });

  it("multiple collections: one product in two collections, no duplicate records", async () => {
    const col = await staff("/api/admin/content/collections", { method: "POST", json: { slug: "qa-spring", name: "QA Spring", status: "published", kind: "collection" } });
    expect(col.status).toBe(201);
    const p = await staff("/api/admin/products", { method: "POST", json: product({ slug: "qa-multi", variants: [{ size_label: "9", sku: "QAMULTI-9", quantity: 1 }], collection_ids: [formalId, col.body.id] }) });
    expect(p.status).toBe(201);
    await staff(`/api/admin/products/${p.body.id}/status`, { method: "POST", json: { status: "published", version: p.body.version } });
    const inFormal = (await anon("/api/products?collection=formal&pageSize=60")).body.products.map((x: { slug: string }) => x.slug);
    const inSpring = (await anon("/api/products?collection=qa-spring&pageSize=60")).body.products.map((x: { slug: string }) => x.slug);
    expect(inFormal).toContain("qa-multi"); expect(inSpring).toContain("qa-multi");
    expect((await service.from("products").select("id").eq("slug", "qa-multi")).data).toHaveLength(1);
    expect((await anon("/shop/qa-spring")).status).toBe(200);
  });
});

describe("preview mode", () => {
  it("staff cookie session + draft mode shows the unpublished draft; the public never sees it", async () => {
    const c = await staff("/api/admin/content/pages", { method: "POST", json: { slug: "qa-preview", title: "QA Preview", sections: [{ type: "title_block", kicker: "QA / PV", title: "Published headline" }] } });
    const r = await staff(`/api/admin/content/pages/${c.body.id}/status`, { method: "POST", json: { status: "published", version: c.body.version } });
    const d = await staff(`/api/admin/content/pages/${c.body.id}`, { method: "PUT", json: { version: r.body.version, draft: { sections: [{ type: "title_block", kicker: "QA / PV", title: "Secret draft headline" }] } } });
    expect(d.status).toBe(200);

    const cookies = await sessionCookies(USERS.staff);
    const on = await fetch(`${APP}/api/preview?path=/qa-preview`, { headers: { cookie: cookies }, redirect: "manual" });
    expect(on.status).toBe(307);
    const bypass = on.headers.getSetCookie().map((s) => s.split(";")[0]).join("; ");
    expect(bypass).toContain("__prerender_bypass");
    const preview = await (await fetch(`${APP}/qa-preview`, { headers: { cookie: `${cookies}; ${bypass}` } })).text();
    expect(preview).toContain("Secret draft headline");
    expect(preview).toContain("Preview mode");

    expect((await anon("/qa-preview")).text).toContain("Published headline");        // public unchanged
    expect((await anon("/qa-preview")).text).not.toContain("Secret draft headline");
    // draft-mode cookie WITHOUT a staff session must not leak drafts (RLS decides, not the cookie)
    // drafts are not readable through the public REST API either (separate staff-only table)
    const rest = await fetch(`${SUPABASE}/rest/v1/pages?select=draft`, { headers: { apikey: ANON } });
    expect(rest.status).toBe(400);
    expect((await fetch(`${SUPABASE}/rest/v1/content_drafts?select=data`, { headers: { apikey: ANON } })).status).toBe(401);
    const leaked = await (await fetch(`${APP}/qa-preview`, { headers: { cookie: bypass } })).text();
    expect(leaked).not.toContain("Secret draft headline");
    // customers cannot enable preview at all; invalid redirect targets are refused
    expect((await fetch(`${APP}/api/preview?path=/x`, { headers: { cookie: await sessionCookies(USERS.customer) }, redirect: "manual" })).status).toBe(403);
    expect((await fetch(`${APP}/api/preview?path=//evil.example`, { headers: { cookie: cookies }, redirect: "manual" })).status).toBe(400);
  });
});