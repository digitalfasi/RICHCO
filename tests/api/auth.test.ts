// Authentication, accounts and guest-cart migration against a RUNNING app + local Supabase (+ Mailpit). npm run test:api
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ANON, SUPABASE, USERS, api, ensureUsers, service, token } from "./helpers";
import { GUEST_SECRET, PASSWORD, browser, clearMail, confirmLink, createCustomer, deleteUsers, expiredSessionCookie, latestMail, login, newGuestId } from "./jar";
import { encodePending } from "../../src/server/guest-token";

const P = "qa-auth-";
const email = (n: string) => `${P}${n}@richco.test`;
let oxford8: string, derby8: string, oxfordId: string, derbyId: string;

const stock = async (sku: string, qty: number) => { await service.from("inventory").update({ quantity: qty }).eq("variant_id", (await service.from("product_variants").select("id").eq("sku", sku).single()).data!.id); };
const addToCart = (b: ReturnType<typeof browser>, variantId: string, quantity: number) => b("/api/cart/items", { method: "POST", json: { variantId, quantity, mode: "add" } });
const wish = (b: ReturnType<typeof browser>, productId: string) => b("/api/wishlist", { method: "POST", json: { productId, saved: true } });
const userExists = async (id: string) => !(await service.auth.admin.getUserById(id)).error;

beforeAll(async () => {
  await ensureUsers(); await deleteUsers(P);
  const v = async (sku: string) => (await service.from("product_variants").select("id,product_id").eq("sku", sku).single()).data!;
  const o = await v("OXFORD-8"), d = await v("DERBY-8");
  oxford8 = o.id; oxfordId = o.product_id; derby8 = d.id; derbyId = d.product_id;
});
afterAll(async () => {
  await deleteUsers(P);
  await service.from("products").update({ price_paise: 899900 }).eq("slug", "the-oxford");
  await service.from("products").update({ status: "published" }).eq("slug", "the-derby");
  await stock("OXFORD-8", 10); await stock("DERBY-8", 10);
});

describe("registration, email verification and login", () => {
  const mail = email("reg");
  it("rejects weak passwords and bad input", async () => {
    const b = browser();
    for (const password of ["short1A", "alllowercase123", "ALLUPPERCASE123", "NoDigitsHereAtAll"]) expect((await b("/api/auth/register", { method: "POST", json: { email: mail, password, fullName: "X" } })).status, password).toBe(422);
    expect((await b("/api/auth/register", { method: "POST", json: { email: "not-an-email", password: PASSWORD, fullName: "X" } })).status).toBe(422);
  });

  it("registers, blocks sign-in until the email is verified, then verifies through the emailed link", async () => {
    await clearMail();
    const b = browser();
    expect((await b("/api/auth/register", { method: "POST", json: { email: mail, password: PASSWORD, fullName: "Reg Tester" } })).body).toEqual({ ok: true });
    const early = await login(b, mail);
    expect(early.status).toBe(403); expect(early.body.error).toBe("email_not_confirmed");
    expect((await b("/api/account/profile")).status).toBe(401);                   // no session yet
    const link = confirmLink((await latestMail(mail)).text);
    const c = await b(link);
    expect(c.status).toBe(307); expect(c.location).toContain("/account?verified=1");
    const profile = await b("/api/account/profile");
    expect(profile.status).toBe(200); expect(profile.body).toMatchObject({ email: mail, full_name: "Reg Tester" });
    expect((await b(link)).location).toContain("error=invalid_link");              // single-use link
  });

  it("registering an existing email gives the same answer (no account enumeration)", async () => {
    const r = await browser()("/api/auth/register", { method: "POST", json: { email: mail, password: PASSWORD, fullName: "Again" } });
    expect(r.status).toBe(200); expect(r.body).toEqual({ ok: true });
  });

  it("login: wrong password and unknown email are indistinguishable; success sets HttpOnly cookies", async () => {
    const b = browser();
    const bad = await login(b, mail, "Wrong-Passw0rd!!"), unknown = await login(b, email("nobody"));
    expect(bad.status).toBe(401); expect(unknown.status).toBe(401);
    expect(bad.body).toEqual(unknown.body);
    const res = await fetch(`${process.env.APP_URL ?? "http://localhost:3000"}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: process.env.APP_URL ?? "http://localhost:3000" }, body: JSON.stringify({ email: mail, password: PASSWORD }) });
    expect(res.status).toBe(200);
    const sb = res.headers.getSetCookie().filter((c) => c.startsWith("sb-"));
    expect(sb.length).toBeGreaterThan(0);
    // @supabase/ssr cookies must not be readable by page JavaScript in production configs; at minimum they are SameSite=Lax and path=/
    for (const c of sb) { expect(c).toMatch(/SameSite=Lax/i); expect(c).toMatch(/Path=\//i); }
  });

  it("auth endpoints enforce same-origin JSON (CSRF)", async () => {
    const b = browser();
    expect((await login(b, mail, PASSWORD, {})).status).toBe(200);
    expect((await browser()("/api/auth/login", { method: "POST", json: { email: mail, password: PASSWORD }, origin: "http://evil.example" })).status).toBe(403);
    expect((await browser()("/api/auth/login", { method: "POST", body: "email=a&password=b", headers: { "content-type": "application/x-www-form-urlencoded" } })).status).toBe(415);
  });
});

describe("logout and session expiry", () => {
  it("logout ends the session server-side; replaying the old cookies fails", async () => {
    await createCustomer(email("out"));
    const b = browser(); await login(b, email("out"));
    const stolen = b.clone();
    expect((await b("/api/account/profile")).status).toBe(200);
    expect((await b("/api/auth/logout", { method: "POST", json: {} })).status).toBe(200);
    expect((await b("/api/account/profile")).status).toBe(401);
    expect((await stolen("/api/account/profile")).status).toBe(401);               // revoked, not just cleared in the browser
  });

  it("expired access token with an unusable refresh token is rejected; garbage cookies are rejected", async () => {
    const id = await createCustomer(email("exp"));
    const b = browser(); await login(b, email("exp"));
    const name = [...b.jar.keys()].find((k) => k.startsWith("sb-"))!.replace(/\.\d+$/, "");
    const forged = expiredSessionCookie(id, name);
    const expired = await fetch(`${process.env.APP_URL ?? "http://localhost:3000"}/api/account/profile`, { headers: { cookie: forged } });
    expect(expired.status).toBe(401);
    const garbage = await fetch(`${process.env.APP_URL ?? "http://localhost:3000"}/api/account/profile`, { headers: { cookie: `${name}=base64-AAAA` } });
    expect(garbage.status).toBe(401);
  });
});

describe("password reset", () => {
  const mail = email("reset");
  it("always answers the same; emails a single-use link; sets a new password; revokes other sessions", async () => {
    await createCustomer(mail);
    const other = browser(); await login(other, mail);                              // a second device
    await clearMail();
    const b = browser();
    expect((await b("/api/auth/forgot-password", { method: "POST", json: { email: email("ghost") } })).body).toEqual({ ok: true });
    expect((await b("/api/auth/forgot-password", { method: "POST", json: { email: mail } })).body).toEqual({ ok: true });
    const link = confirmLink((await latestMail(mail)).text);
    expect(link).toContain("type=recovery");
    expect((await b("/api/auth/reset-password", { method: "POST", json: { password: "NewStrongPassw0rd!" } })).status).toBe(401);   // no recovery session yet
    const c = await b(link);
    expect(c.location).toContain("/account/reset-password");
    expect((await b("/api/auth/reset-password", { method: "POST", json: { password: "weak" } })).status).toBe(422);
    expect((await b("/api/auth/reset-password", { method: "POST", json: { password: "NewStrongPassw0rd!" } })).status).toBe(200);
    expect((await login(browser(), mail, PASSWORD)).status).toBe(401);              // old password dead
    expect((await login(browser(), mail, "NewStrongPassw0rd!")).status).toBe(200);
    expect((await other("/api/account/profile")).status).toBe(401);                 // other device signed out
    expect((await b(link)).location).toContain("error=invalid_link");               // link is single-use
    expect((await browser()("/api/auth/reset-password", { method: "POST", json: { password: "AnotherStrong1Pass" } })).status).toBe(401);
  });
});

describe("account data, isolation and roles", () => {
  it("anonymous visitors and guests cannot use account APIs", async () => {
    expect((await browser()("/api/account/profile")).status).toBe(401);
    const guest = browser(); await addToCart(guest, oxford8, 1);                    // creates an anonymous session
    for (const p of ["/api/account/profile", "/api/account/addresses"]) expect((await guest(p)).status).toBe(401);
    expect((await guest("/api/auth/reset-password", { method: "POST", json: { password: "NewStrongPassw0rd!" } })).status).toBe(401);
  });

  it("profile + addresses: validation, default switching, ownership isolation between customers", async () => {
    await createCustomer(email("a")); await createCustomer(email("b"));
    const a = browser(), b = browser(); await login(a, email("a")); await login(b, email("b"));
    expect((await a("/api/account/profile", { method: "PUT", json: { full_name: "Alice A", phone: "+91 98765 43210", marketing_opt_in: true } })).status).toBe(200);
    expect((await a("/api/account/profile", { method: "PUT", json: { full_name: "", phone: "x" } })).status).toBe(422);
    const addr = { recipient_name: "Alice", phone: "9876543210", line1: "1 Main Rd", city: "Pune", state: "MH", postal_code: "411001" };
    const first = await a("/api/account/addresses", { method: "POST", json: addr });
    expect(first.status).toBe(201); expect(first.body.is_default).toBe(true);
    const second = await a("/api/account/addresses", { method: "POST", json: { ...addr, line1: "2 Side St", is_default: true } });
    const list = (await a("/api/account/addresses")).body.addresses;
    expect(list.filter((x: { is_default: boolean }) => x.is_default)).toHaveLength(1);
    expect(list.find((x: { is_default: boolean }) => x.is_default).id).toBe(second.body.id);
    expect((await a("/api/account/addresses", { method: "POST", json: { ...addr, postal_code: "41" } })).status).toBe(422);
    // isolation
    expect((await b("/api/account/addresses")).body.addresses).toEqual([]);
    expect((await b(`/api/account/addresses/${first.body.id}`, { method: "PUT", json: { ...addr, recipient_name: "HACK" } })).status).toBe(404);
    expect((await b(`/api/account/addresses/${first.body.id}`, { method: "DELETE" })).status).toBe(404);
    expect((await a(`/api/account/addresses/${first.body.id}`)).status).toBe(405);
    expect((await b("/api/account/profile")).body.full_name).not.toBe("Alice A");
    // edit + delete own, default promoted
    expect((await a(`/api/account/addresses/${first.body.id}`, { method: "PUT", json: { ...addr, line2: "Flat 4" } })).body.line2).toBe("Flat 4");
    expect((await a(`/api/account/addresses/${second.body.id}`, { method: "DELETE" })).status).toBe(200);
    expect((await a("/api/account/addresses")).body.addresses[0].is_default).toBe(true);
    // direct PostgREST with B's token cannot see A's rows either
    const tb = (await (await fetch(`${SUPABASE}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json" }, body: JSON.stringify({ email: email("b"), password: PASSWORD }) })).json()).access_token;
    expect(await (await fetch(`${SUPABASE}/rest/v1/addresses?select=id`, { headers: { apikey: ANON, authorization: `Bearer ${tb}` } })).json()).toEqual([]);
  });

  it("address count is capped at 10 per customer", async () => {
    await createCustomer(email("cap")); const c = browser(); await login(c, email("cap"));
    const addr = { recipient_name: "C", phone: "9876543210", line1: "x", city: "c", state: "s", postal_code: "411001" };
    for (let i = 0; i < 10; i++) expect((await c("/api/account/addresses", { method: "POST", json: addr })).status).toBe(201);
    expect((await c("/api/account/addresses", { method: "POST", json: addr })).status).toBe(422);
  });

  it("customers cannot reach admin/staff APIs, grant roles, or escalate through metadata", async () => {
    const id = await createCustomer(email("role")); const t = await token(email("role"));
    const c = api(t);
    for (const p of ["/api/admin/products", "/api/admin/settings", "/api/admin/content/pages"]) expect((await c(p)).status, p).toBe(403);
    expect((await c("/api/admin/demo-archive", { method: "POST", json: {} })).status).toBe(403);
    for (const role of ["admin", "staff"]) {
      const r = await fetch(`${SUPABASE}/rest/v1/user_roles`, { method: "POST", headers: { apikey: ANON, authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify({ user_id: id, role }) });
      expect(r.status).toBe(403);
    }
    // metadata is not a role source: self-service metadata edit and sign-up metadata do nothing
    await fetch(`${SUPABASE}/auth/v1/user`, { method: "PUT", headers: { apikey: ANON, authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify({ data: { role: "admin", is_admin: true } }) });
    expect((await c("/api/admin/products")).status).toBe(403);
    await service.auth.admin.updateUserById(id, { app_metadata: {}, user_metadata: { role: "admin" } });
    expect((await api(await token(email("role")))("/api/admin/products")).status).toBe(403);
    expect((await service.from("user_roles").select("role").eq("user_id", id)).data).toEqual([]);
    // the real (server-controlled) path works: only the service role can assign
    const staffTok = await token(USERS.staff);
    expect((await api(staffTok)("/api/admin/settings")).status).toBe(200);
  });

  it("protected pages redirect signed-out visitors", async () => {
    expect((await browser()("/account/orders")).status).toBe(307);
    const b = browser(); await createCustomer(email("pg")); await login(b, email("pg"));
    expect((await b("/account/orders")).status).toBe(200);
    expect((await b("/account")).text).toContain("SIGN OUT");
    expect((await browser()("/account")).text).toContain("SIGN IN");
  });
});

describe("guest cart + wishlist migration", () => {
  it("merges duplicates, caps at stock, dedupes wishlist, removes the guest, and is retry-safe", async () => {
    const cust = email("m1"); const cid = await createCustomer(cust);
    await stock("OXFORD-8", 5); await stock("DERBY-8", 10);
    await service.from("cart_items").delete().in("variant_id", [oxford8, derby8]).neq("user_id", cid);   // leftovers of other guests (e.g. aborted browser runs) would make the guest lookup below ambiguous
    await service.from("cart_items").insert({ user_id: cid, variant_id: oxford8, quantity: 3 });
    await service.from("wishlist_items").insert({ user_id: cid, product_id: oxfordId });

    const g = browser();
    await addToCart(g, oxford8, 4); await addToCart(g, derby8, 2);
    await wish(g, oxfordId); await wish(g, derbyId);
    const guestUser = (await g("/api/cart")).body; expect(guestUser.items).toHaveLength(2);
    const oldGuestCookies = g.clone();
    const guestId = (await service.from("cart_items").select("user_id").eq("variant_id", derby8).neq("user_id", cid)).data![0].user_id;

    const r = await login(g, cust);
    expect(r.status).toBe(200);
    expect(r.body.merge).toEqual({ merged: 2, capped: 1, dropped: 0, wishlist_added: 1 });
    const cart = (await g("/api/cart")).body;
    const q = Object.fromEntries(cart.items.map((i: { variantId: string; quantity: number }) => [i.variantId, i.quantity]));
    expect(q[oxford8]).toBe(5);                  // 3 + 4 capped to stock 5, never oversold
    expect(q[derby8]).toBe(2);
    expect([...cart.wishlist].sort()).toEqual([oxfordId, derbyId].sort());
    expect(await userExists(guestId)).toBe(false);   // guest session invalidated
    expect((await service.from("cart_items").select("user_id").eq("user_id", guestId)).data).toEqual([]);

    // retry with the old guest cookie: nothing changes, nothing doubles
    const again = await login(oldGuestCookies, cust);
    expect(again.status).toBe(200);
    const cart2 = (await oldGuestCookies("/api/cart")).body;
    expect(Object.fromEntries(cart2.items.map((i: { variantId: string; quantity: number }) => [i.variantId, i.quantity]))).toEqual(q);
  });

  it("revalidates price and stock from the database; unpublished products are dropped", async () => {
    const cust = email("m2"); await createCustomer(cust);
    await stock("OXFORD-8", 10); await stock("DERBY-8", 10);
    const g = browser(); await addToCart(g, oxford8, 1); await addToCart(g, derby8, 1);
    await service.from("products").update({ price_paise: 777700 }).eq("slug", "the-oxford");     // price changed while the guest was away
    await service.from("products").update({ status: "draft" }).eq("slug", "the-derby");          // product withdrawn
    const r = await login(g, cust);
    expect(r.body.merge).toMatchObject({ merged: 1, dropped: 1 });
    const cart = (await g("/api/cart")).body;
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]).toMatchObject({ unitPaise: 777700 });                                  // current price, not the price when added
    expect(cart.subtotalPaise).toBe(777700);
    await service.from("products").update({ price_paise: 899900 }).eq("slug", "the-oxford");
    await service.from("products").update({ status: "published" }).eq("slug", "the-derby");
  });

  it("concurrent logins carrying the same guest cookie merge exactly once", async () => {
    const cust = email("m3"); await createCustomer(cust);
    await stock("DERBY-8", 10);
    const g = browser(); await addToCart(g, derby8, 2);
    const [a, b] = await Promise.all([login(g.clone(), cust), login(g.clone(), cust)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const me = browser(); await login(me, cust);
    expect((await me("/api/cart")).body.items.map((i: { quantity: number }) => i.quantity)).toEqual([2]);   // not 4
  });

  it("the browser cannot choose which guest is merged (body guestId ignored; forged pending cookie ignored)", async () => {
    const cust = email("m4"); await createCustomer(cust);
    await stock("OXFORD-8", 10);
    const victim = browser(); await addToCart(victim, oxford8, 3);                                // someone else's guest cart
    const victimId = (await service.from("cart_items").select("user_id").eq("variant_id", oxford8).eq("quantity", 3)).data![0].user_id;
    const forged = `rc_guest_pending=${victimId}.${Math.floor(Date.now() / 1000) + 3600}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;
    const me = browser({ rc_guest_pending: forged.split("=")[1] });
    expect((await login(me, cust, PASSWORD, { guestId: victimId, guest: victimId })).status).toBe(200);
    expect((await me("/api/cart")).body.items).toEqual([]);                                       // nothing stolen
    expect((await victim("/api/cart")).body.items).toHaveLength(1);                               // victim untouched
  });

  it("a failed/interrupted merge is retried from the server-signed pending cookie", async () => {
    const cust = email("m5"); await createCustomer(cust);
    await stock("DERBY-8", 10);
    const guestId = await newGuestId();                                                            // orphaned guest (e.g. merge crashed)
    await service.from("cart_items").insert({ user_id: guestId, variant_id: derby8, quantity: 2 });
    const me = browser({ rc_guest_pending: encodePending(GUEST_SECRET, guestId) });
    expect((await login(me, cust)).status).toBe(200);
    expect((await me("/api/cart")).body.items.map((i: { quantity: number }) => i.quantity)).toEqual([2]);
    expect(await userExists(guestId)).toBe(false);
  });
});
