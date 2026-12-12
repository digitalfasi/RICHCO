// Stage 6 admin API: dashboard, users/roles, audit, media library, inventory list, deletes, drafts. npm run test:api
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APP, PNG_1PX, SUPABASE, USERS, api, ensureUsers, service, token } from "./helpers";
import { createCustomer, deleteUsers } from "./jar";

let admin: ReturnType<typeof api>, staff: ReturnType<typeof api>, customer: ReturnType<typeof api>, anon: ReturnType<typeof api>;
let formalId: string;
const CUST = "qa-adm-user@richco.test";

async function upload(tok: string, bucket: "product-images" | "site-media") {
  const f = new FormData(); f.set("bucket", bucket); f.set("alt", "qa pixel"); f.set("file", new File([PNG_1PX], "p.png", { type: "image/png" }));
  const r = await fetch(`${APP}/api/admin/media`, { method: "POST", headers: { authorization: `Bearer ${tok}` }, body: f });
  return { status: r.status, body: await r.json() };
}

beforeAll(async () => {
  await ensureUsers(); await deleteUsers("qa-adm-");
  admin = api(await token(USERS.admin)); staff = api(await token(USERS.staff)); customer = api(await token(USERS.customer)); anon = api();
  formalId = (await service.from("collections").select("id").eq("slug", "formal").single()).data!.id;
});
afterAll(async () => {
  await deleteUsers("qa-adm-");
  await service.from("products").delete().like("slug", "qa-x-%");
  await service.from("pages").delete().like("slug", "qa-x-%");
  await service.from("collections").delete().like("slug", "qa-x-%");
  await service.from("banners").delete().like("message", "QA X%");
  const staffId = (await service.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === USERS.staff)?.id ?? "";
  for (const m of (await service.from("media_assets").select("bucket,path").eq("created_by", staffId).like("alt_text", "qa pixel")).data ?? []) { await service.storage.from(m.bucket).remove([m.path]); await service.from("media_assets").delete().eq("bucket", m.bucket).eq("path", m.path); }
});

describe("dashboard", () => {
  it("is staff/admin only and returns real numbers", async () => {
    expect((await anon("/api/admin/dashboard")).status).toBe(401);
    expect((await customer("/api/admin/dashboard")).status).toBe(403);
    const s = await staff("/api/admin/dashboard");
    expect(s.status).toBe(200);
    expect(s.body.stats.products.published).toBeGreaterThanOrEqual(10);
    expect(Array.isArray(s.body.stats.low_stock)).toBe(true);
    expect(s.body.recent).toEqual([]);                                   // audit feed is admin-only
    expect((await admin("/api/admin/dashboard")).body.recent.length).toBeGreaterThan(0);
  });
});

describe("users & roles (admin only)", () => {
  it("staff and customers cannot list users or change roles", async () => {
    for (const c of [staff, customer, anon]) expect((await c("/api/admin/users")).status).not.toBe(200);
    expect((await staff("/api/admin/users")).status).toBe(403);
    const id = await createCustomer(CUST);
    expect((await staff(`/api/admin/users/${id}/role`, { method: "PUT", json: { role: "staff" } })).status).toBe(403);
    expect((await customer(`/api/admin/users/${id}/role`, { method: "PUT", json: { role: "admin" } })).status).toBe(403);
  });

  it("admin lists users, assigns and revokes roles; guards protect admins", async () => {
    const id = await createCustomer(CUST);
    const list = await admin(`/api/admin/users?q=qa-adm-user`);
    expect(list.status).toBe(200); expect(list.body.users[0]).toMatchObject({ email: CUST, role: "customer" });
    expect((await admin(`/api/admin/users/${id}/role`, { method: "PUT", json: { role: "superuser" } })).status).toBe(422);
    const up = await admin(`/api/admin/users/${id}/role`, { method: "PUT", json: { role: "staff" } });
    expect(up.status).toBe(200); expect(up.body).toMatchObject({ role: "staff", previous: "customer" });
    const tok = await (await fetch(`${SUPABASE}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? (await import("./helpers")).ANON, "content-type": "application/json" }, body: JSON.stringify({ email: CUST, password: "Local-Test-Passw0rd!" }) })).json();
    expect((await api(tok.access_token)("/api/admin/dashboard")).status).toBe(200);          // new staff can use the CMS
    expect((await api(tok.access_token)("/api/admin/users")).status).toBe(403);               // but not user management
    expect((await admin(`/api/admin/users/${id}/role`, { method: "PUT", json: { role: "customer" } })).status).toBe(200);
    expect((await api(tok.access_token)("/api/admin/dashboard")).status).toBe(403);           // revoked immediately
    const adminId = (await service.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === USERS.admin)!.id;
    const self = await admin(`/api/admin/users/${adminId}/role`, { method: "PUT", json: { role: "customer" } });
    expect(self.status).toBe(422); expect(self.body.error).toBe("cannot_change_own_role");
  });

  it("role changes are written to the audit log with the acting admin", async () => {
    expect((await staff("/api/admin/audit")).status).toBe(403);
    const r = await admin("/api/admin/audit?table=user_roles&pageSize=5");
    expect(r.status).toBe(200);
    expect(r.body.items.length).toBeGreaterThan(0);
    expect(r.body.items[0].actor_email).toBe(USERS.admin);
    expect((await admin("/api/admin/audit?action=NOPE")).status).toBe(422);
  });
});

describe("media library", () => {
  it("lists, reports usage, blocks deleting referenced files, deletes unused ones", async () => {
    const t = await token(USERS.staff);
    const up = await upload(t, "site-media"); expect(up.status).toBe(201);
    const list = await staff("/api/admin/media?bucket=site-media&pageSize=100");
    expect(list.status).toBe(200); expect(list.body.items.some((m: { id: string }) => m.id === up.body.id)).toBe(true);
    expect((await customer("/api/admin/media")).status).toBe(403);
    expect((await staff(`/api/admin/media/${up.body.id}`)).body.inUse).toBe(false);

    // reference it from a page draft -> delete blocked
    const pg = await staff("/api/admin/content/pages", { method: "POST", json: { slug: "qa-x-media", title: "M", sections: [{ type: "page_hero", kicker: "k", title: "t", intro: "i", image: up.body.ref, alt: "a" }] } });
    expect(pg.status).toBe(201);
    const blocked = await staff(`/api/admin/media/${up.body.id}`, { method: "DELETE" });
    expect(blocked.status).toBe(409); expect(blocked.body.error).toMatch(/^media_in_use/);
    await staff(`/api/admin/content/pages/${pg.body.id}`, { method: "DELETE" });
    const ok = await staff(`/api/admin/media/${up.body.id}`, { method: "DELETE" });
    expect(ok.status).toBe(200);
    expect((await fetch(`${SUPABASE}/storage/v1/object/public/${up.body.bucket}/${up.body.path}`)).status).toBe(400);   // gone from storage
    expect((await staff(`/api/admin/media/${up.body.id}`)).status).toBe(404);
  });

  it("product images in use cannot be deleted; storage uploads reject non-images", async () => {
    const t = await token(USERS.staff);
    const up = await upload(t, "product-images");
    const p = await staff("/api/admin/products", { method: "POST", json: { slug: "qa-x-prod", name: "QA X Prod", gender: "men", price_paise: 100000, collection_ids: [formalId], images: [{ storage_path: up.body.path, is_hero: true, is_card: true, is_hover: true }], variants: [{ size_label: "9", sku: "QAX-9", quantity: 2 }] } });
    expect(p.status).toBe(201);
    const blocked = await staff(`/api/admin/media/${up.body.id}`, { method: "DELETE" });
    expect(blocked.status).toBe(409);
    expect(JSON.parse(blocked.body.error.replace("media_in_use:", "")).products).toBe(1);
    const f = new FormData(); f.set("bucket", "site-media"); f.set("file", new File(["<svg onload=alert(1)>"], "x.svg", { type: "image/svg+xml" }));
    expect((await fetch(`${APP}/api/admin/media`, { method: "POST", headers: { authorization: `Bearer ${t}` }, body: f })).status).toBe(415);   // SVG (script-capable) refused
  });
});

describe("inventory list & thresholds", () => {
  it("lists variants with product names, filters, and updates the low-stock threshold", async () => {
    expect((await customer("/api/admin/inventory")).status).toBe(403);
    const all = await staff("/api/admin/inventory?pageSize=100");
    expect(all.status).toBe(200); expect(all.body.total).toBeGreaterThanOrEqual(57);
    expect(all.body.items[0].variant.product.name).toBeTruthy();
    const q = await staff("/api/admin/inventory?q=OXFORD-8");
    expect(q.body.items.map((i: { variant: { sku: string } }) => i.variant.sku)).toContain("OXFORD-8");
    expect((await staff("/api/admin/inventory?q=zzzznomatch")).body.items).toEqual([]);
    const vid = q.body.items.find((i: { variant: { sku: string } }) => i.variant.sku === "OXFORD-8").variant.id;
    expect((await staff(`/api/admin/inventory/${vid}`, { method: "PUT", json: { low_stock_threshold: 3 } })).body.low_stock_threshold).toBe(3);
    expect((await staff(`/api/admin/inventory/${vid}`, { method: "PUT", json: { low_stock_threshold: -1 } })).status).toBe(422);
    await staff(`/api/admin/inventory/${vid}`, { method: "PUT", json: { low_stock_threshold: 0 } });
  });
});

describe("deletes, drafts and guards", () => {
  it("only draft products can be deleted", async () => {
    const mk = (slug: string) => staff("/api/admin/products", { method: "POST", json: { slug, name: slug, gender: "men", price_paise: 100000, collection_ids: [formalId], images: [{ storage_path: "the-oxford-view-1.jpg", is_hero: true }], variants: [{ size_label: "9", sku: slug.toUpperCase().replace(/-/g, "") + "-9" }] } });
    const d = await mk("qa-x-del"); expect(d.status).toBe(201);
    expect((await staff(`/api/admin/products/${d.body.id}`, { method: "DELETE" })).status).toBe(200);
    expect((await service.from("products").select("id").eq("id", d.body.id)).data).toEqual([]);
    const p = await mk("qa-x-live");
    await staff(`/api/admin/products/${p.body.id}/status`, { method: "POST", json: { status: "published", version: p.body.version } });
    const blocked = await staff(`/api/admin/products/${p.body.id}`, { method: "DELETE" });
    expect(blocked.status).toBe(409);
    expect((await customer(`/api/admin/products/${p.body.id}`, { method: "DELETE" })).status).toBe(403);
  });

  it("page: single GET shows the draft; discard drops it; published pages cannot be deleted", async () => {
    const c = await staff("/api/admin/content/pages", { method: "POST", json: { slug: "qa-x-page", title: "Orig", sections: [] } });
    const put = await staff(`/api/admin/content/pages/${c.body.id}`, { method: "PUT", json: { version: c.body.version, draft: { title: "Changed" } } });
    const one = await staff(`/api/admin/content/pages/${c.body.id}`);
    expect(one.body.row.title).toBe("Orig"); expect(one.body.draft.title).toBe("Changed");
    expect((await staff(`/api/admin/content/pages/${c.body.id}/draft`, { method: "DELETE" })).body.discarded).toBe(1);
    expect((await staff(`/api/admin/content/pages/${c.body.id}`)).body.draft).toBeNull();
    const pub = await staff(`/api/admin/content/pages/${c.body.id}/status`, { method: "POST", json: { status: "published", version: put.body.version } });
    expect((await staff(`/api/admin/content/pages/${c.body.id}`, { method: "DELETE" })).body.error).toBe("unpublish_first");
    await staff(`/api/admin/content/pages/${c.body.id}/status`, { method: "POST", json: { status: "archived", version: pub.body.version } });
    expect((await staff(`/api/admin/content/pages/${c.body.id}`, { method: "DELETE" })).status).toBe(200);
  });

  it("collections: draft + empty can be deleted; ones with products cannot", async () => {
    const col = await staff("/api/admin/content/collections", { method: "POST", json: { slug: "qa-x-col", name: "QA X Col" } });
    expect(col.status).toBe(201);
    const p = await staff("/api/admin/products", { method: "POST", json: { slug: "qa-x-incol", name: "In col", gender: "men", price_paise: 100000, collection_ids: [col.body.id] } });
    expect((await staff(`/api/admin/content/collections/${col.body.id}`, { method: "DELETE" })).body.error).toBe("collection_in_use");
    await staff(`/api/admin/products/${p.body.id}`, { method: "DELETE" });
    expect((await staff(`/api/admin/content/collections/${col.body.id}`, { method: "DELETE" })).status).toBe(200);
  });
});
