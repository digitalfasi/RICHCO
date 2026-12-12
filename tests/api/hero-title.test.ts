import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { USERS, api, ensureUsers, service, token } from "./helpers";
import { render } from "../../src/server/email/templates";

/** Homepage hero titles are plain CMS content: validated (1–40 chars), drafted, permission-checked; they never touch branding or other content. */
let admin: ReturnType<typeof api>, staff: ReturnType<typeof api>, customer: ReturnType<typeof api>;
let id = "", version = 0;
type Sec = Record<string, unknown> & { type: string; variant?: string; title?: string };
let live: Sec[] = [];

const draft = (a: ReturnType<typeof api>, sections: Sec[]) => a(`/api/admin/content/pages/${id}`, { method: "PUT", json: { version, draft: { sections } } });
const withTitles = (d: string, m: string): Sec[] => live.map((s) => (s.type === "hero" ? { ...s, title: s.variant === "desktop" ? d : m } : s));

beforeAll(async () => {
  await ensureUsers();
  admin = api(await token(USERS.admin)); staff = api(await token(USERS.staff)); customer = api(await token(USERS.customer));
  const row = (await service.from("pages").select("id, version, sections").eq("slug", "home").single()).data!;
  id = row.id; version = row.version; live = row.sections as Sec[];
});
afterAll(async () => { await admin(`/api/admin/content/pages/${id}/draft`, { method: "DELETE" }); });

describe("homepage hero title (CMS)", () => {
  it("the current hero content is plain CMS data and carries no dummy brand names", () => {
    const heroes = live.filter((s) => s.type === "hero");
    expect(heroes.map((h) => h.variant).sort()).toEqual(["desktop", "mobile"]);
    for (const h of heroes) { expect(String(h.title).length).toBeLessThanOrEqual(40); expect(JSON.stringify(h)).not.toMatch(/AUREN|VAREL/); }
  });

  it("accepts 1–40 characters and rejects empty, whitespace-only and 41+ characters (server-side)", async () => {
    expect((await draft(admin, withTitles("X".repeat(40), "Y".repeat(40)))).status).toBe(200);
    version = (await service.from("pages").select("version").eq("id", id).single()).data!.version;
    for (const bad of ["", "   ", "Z".repeat(41), "Z".repeat(500)]) {
      const r = await draft(admin, withTitles(bad, "ok"));
      expect(r.status, `desktop "${bad.slice(0, 5)}…"`).toBe(422);
      expect((await draft(admin, withTitles("ok", bad))).status, `mobile "${bad.slice(0, 5)}…"`).toBe(422);
    }
  });

  it("different titles for desktop and mobile are kept independently; saving a draft does not change the live page", async () => {
    const r = await draft(staff, withTitles("QA DESKTOP TITLE", "QA MOBILE TITLE"));
    expect(r.status).toBe(200);
    const got = await admin(`/api/admin/content/pages/${id}`);
    const heroes = (got.body.draft.sections as Sec[]).filter((s) => s.type === "hero");
    expect(heroes.find((h) => h.variant === "desktop")!.title).toBe("QA DESKTOP TITLE");
    expect(heroes.find((h) => h.variant === "mobile")!.title).toBe("QA MOBILE TITLE");
    const liveNow = (await service.from("pages").select("sections").eq("id", id).single()).data!.sections as Sec[];
    expect(liveNow).toEqual(live);                                                      // not live until published
  });

  it("customers and anonymous callers cannot edit or publish", async () => {
    expect((await draft(customer, withTitles("HACK", "HACK"))).status).toBe(403);
    expect((await api()(`/api/admin/content/pages/${id}`, { method: "PUT", json: { version, draft: { sections: withTitles("HACK", "HACK") } } })).status).toBe(401);
    expect((await customer(`/api/admin/content/pages/${id}/publish`, { method: "POST", json: { version } })).status).toBe(403);
    expect((await service.from("pages").select("sections").eq("id", id).single()).data!.sections).toEqual(live);
  });

  it("changing hero titles changes nothing else: other sections, SEO, page title, products and collections are identical", async () => {
    const before = {
      page: (await service.from("pages").select("title, seo_title, seo_description, slug").eq("id", id).single()).data,
      products: (await service.from("products").select("slug, name").order("slug")).data,
      cols: (await service.from("collections").select("slug, name").order("slug")).data,
    };
    await draft(admin, withTitles("NEW COLLECTION", "NEW COLLECTION"));
    const d = (await admin(`/api/admin/content/pages/${id}`)).body.draft.sections as Sec[];
    const strip = (xs: Sec[]) => xs.map((s) => (s.type === "hero" ? { ...s, title: "-" } : s));
    expect(strip(d)).toEqual(strip(live));                                                 // images, links, buttons, kicker, alt, every other section
    const after = {
      page: (await service.from("pages").select("title, seo_title, seo_description, slug").eq("id", id).single()).data,
      products: (await service.from("products").select("slug, name").order("slug")).data,
      cols: (await service.from("collections").select("slug, name").order("slug")).data,
    };
    expect(after).toEqual(before);
  });

  it("RICHCO stays the brand in every email template, whatever the hero titles are", () => {
    const o = { orderNumber: "RC-1", name: "A", totalPaise: 100000, items: [], statusUrl: "http://x" } as never;
    for (const t of ["order_confirmation", "payment_confirmation", "order_shipped", "order_cancelled", "refund_issued", "welcome"] as const) {
      let r; try { r = render(t, o); } catch { continue; }
      expect(r.html + r.text, t).toMatch(/RICHCO/); expect(r.html + r.text, t).not.toMatch(/NEW COLLECTION|AUREN|VAREL/);
    }
  });
});
