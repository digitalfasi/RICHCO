import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APP, USERS, ensureUsers, service, sessionCookies } from "./helpers";

const RUN = Date.now();

describe("Journal listing card image (card_path) replace & remove persistence", () => {
  let articleId = "";
  let slug = "";
  let adminCookie = "";

  const adminFetch = async (path: string, init: RequestInit & { json?: unknown } = {}) => {
    const headers = new Headers(init.headers);
    headers.set("cookie", adminCookie);
    headers.set("origin", APP);
    if (init.json !== undefined) {
      headers.set("content-type", "application/json");
      init.body = JSON.stringify(init.json);
    }
    const res = await fetch(APP + path, { ...init, headers });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, ok: res.ok, data };
  };

  beforeAll(async () => {
    await ensureUsers();
    adminCookie = await sessionCookies(USERS.admin);
    slug = `test-vault-card-${RUN}`;

    const created = await adminFetch("/api/admin/content/articles", {
      method: "POST",
      json: {
        slug,
        title: `Vault Card Test ${RUN}`,
        kicker: "GUIDE",
        excerpt: `Vault Card Excerpt ${RUN}`,
        body_md: "Editorial story body for card image persistence verification.",
        cover_path: `site-media/main-cover-${RUN}.jpg`,
        card_path: `site-media/card-initial-${RUN}.jpg`,
        cover_alt: "Test shoe",
        sort_order: 0,
      },
    });
    expect(created.status).toBe(201);
    articleId = created.data.id;

    // Publish initial article
    const pub = await adminFetch(`/api/admin/content/articles/${articleId}/status`, {
      method: "POST",
      json: { status: "published", version: created.data.version },
    });
    expect(pub.ok).toBe(true);
  }, 30000);

  afterAll(async () => {
    if (articleId) {
      await service.from("content_drafts").delete().eq("kind", "article").eq("entity_id", articleId);
      await service.from("journal_articles").delete().eq("id", articleId);
    }
  }, 30000);

  it("persists replaced card_path and falls back to cover_path when card_path is removed", async () => {
    // 1. Replace card_path without changing cover_path
    const cur1 = await adminFetch(`/api/admin/content/articles/${articleId}`);
    expect(cur1.ok).toBe(true);

    const save1 = await adminFetch(`/api/admin/content/articles/${articleId}`, {
      method: "PUT",
      json: {
        version: cur1.data.row.version,
        draft: {
          title: `Vault Card Test ${RUN}`,
          cover_path: `site-media/main-cover-${RUN}.jpg`,
          card_path: `site-media/card-replaced-${RUN}.jpg`,
        },
      },
    });
    expect(save1.ok).toBe(true);

    const cur1b = await adminFetch(`/api/admin/content/articles/${articleId}`);
    expect(cur1b.data.draft?.card_path).toBe(`site-media/card-replaced-${RUN}.jpg`);

    const pub1 = await adminFetch(`/api/admin/content/articles/${articleId}/publish`, {
      method: "POST",
      json: { version: cur1b.data.row.version },
    });
    expect(pub1.ok).toBe(true);

    const afterReplace = await adminFetch(`/api/admin/content/articles/${articleId}`);
    expect(afterReplace.data.row.card_path).toBe(`site-media/card-replaced-${RUN}.jpg`);
    expect(afterReplace.data.row.cover_path).toBe(`site-media/main-cover-${RUN}.jpg`);

    const vaultRes1 = await fetch(`${APP}/journal`, { cache: "no-store" });
    const html1 = await vaultRes1.text();
    expect(html1).toContain(`card-replaced-${RUN}.jpg`);
    expect(html1).not.toContain(`card-initial-${RUN}.jpg`);

    // 2. Remove card_path (null) -> persists NULL and falls back to cover_path
    const save2 = await adminFetch(`/api/admin/content/articles/${articleId}`, {
      method: "PUT",
      json: {
        version: afterReplace.data.row.version,
        draft: {
          title: `Vault Card Test ${RUN}`,
          cover_path: `site-media/main-cover-${RUN}.jpg`,
          card_path: null,
        },
      },
    });
    expect(save2.ok).toBe(true);

    const cur2b = await adminFetch(`/api/admin/content/articles/${articleId}`);
    expect(cur2b.data.draft?.card_path).toBeNull();

    const pub2 = await adminFetch(`/api/admin/content/articles/${articleId}/publish`, {
      method: "POST",
      json: { version: cur2b.data.row.version },
    });
    expect(pub2.ok).toBe(true);

    const afterRemove = await adminFetch(`/api/admin/content/articles/${articleId}`);
    expect(afterRemove.data.row.card_path).toBeNull();
    expect(afterRemove.data.row.cover_path).toBe(`site-media/main-cover-${RUN}.jpg`);

    const vaultRes2 = await fetch(`${APP}/journal`, { cache: "no-store" });
    const html2 = await vaultRes2.text();
    expect(html2).toContain(`main-cover-${RUN}.jpg`);
    expect(html2).not.toContain(`card-replaced-${RUN}.jpg`);

    // 3. Update published_at from Admin -> persists and renders exact UTC calendar date on /article/[slug]
    const save3 = await adminFetch(`/api/admin/content/articles/${articleId}`, {
      method: "PUT",
      json: {
        version: afterRemove.data.row.version,
        draft: {
          title: `Vault Card Test ${RUN}`,
          cover_path: `site-media/main-cover-${RUN}.jpg`,
          published_at: "2026-08-15T00:00:00.000Z",
        },
      },
    });
    expect(save3.ok).toBe(true);

    const cur3b = await adminFetch(`/api/admin/content/articles/${articleId}`);
    const pub3 = await adminFetch(`/api/admin/content/articles/${articleId}/publish`, {
      method: "POST",
      json: { version: cur3b.data.row.version },
    });
    expect(pub3.ok).toBe(true);

    const artRes = await fetch(`${APP}/article/${slug}`, { cache: "no-store" });
    const artHtml = await artRes.text();
    expect(artHtml).toContain("15 Aug 2026");
  }, 30000);
});
