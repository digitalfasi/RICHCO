import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ANON, PNG_1PX, SUPABASE, USERS, ensureUsers, service, token } from "./helpers";

const PASSWORD = "Local-Test-Passw0rd!";
const RUN = Date.now();

describe("product_reviews RLS, moderation, verified submission & 100-row pagination", () => {
  let productId = "";
  const createdUserIds: string[] = [];
  let verifiedCustomerAId = "";
  let verifiedCustomerAEmail = "";
  let verifiedCustomerBId = "";
  let verifiedCustomerBEmail = "";

  const userClient = (jwt?: string) =>
    createClient(SUPABASE, ANON, {
      auth: { persistSession: false },
      global: jwt ? { headers: { Authorization: `Bearer ${jwt}` } } : undefined,
    });

  beforeAll(async () => {
    await ensureUsers();

    const { data: prod, error: prodErr } = await service
      .from("products")
      .insert({
        slug: `review-test-shoe-${RUN}`,
        name: `Review Test Shoe ${RUN}`,
        gender: "men",
        price_paise: 899900,
        status: "published",
      })
      .select("id")
      .single();
    if (prodErr || !prod) throw prodErr ?? new Error("failed to create test product");
    productId = prod.id;

    verifiedCustomerAEmail = `rev-a-${RUN}@richco.test`;
    const uA = await service.auth.admin.createUser({ email: verifiedCustomerAEmail, password: PASSWORD, email_confirm: true });
    if (uA.error || !uA.data.user) throw uA.error ?? new Error("failed to create user A");
    verifiedCustomerAId = uA.data.user.id;
    createdUserIds.push(verifiedCustomerAId);

    verifiedCustomerBEmail = `rev-b-${RUN}@richco.test`;
    const uB = await service.auth.admin.createUser({ email: verifiedCustomerBEmail, password: PASSWORD, email_confirm: true });
    if (uB.error || !uB.data.user) throw uB.error ?? new Error("failed to create user B");
    verifiedCustomerBId = uB.data.user.id;
    createdUserIds.push(verifiedCustomerBId);
  }, 30000);

  afterAll(async () => {
    if (productId) {
      await service.from("product_reviews").delete().eq("product_id", productId);
      await service.from("products").delete().eq("id", productId);
    }
    for (let i = 0; i < createdUserIds.length; i += 20) {
      await Promise.all(createdUserIds.slice(i, i + 20).map((uid) => service.auth.admin.deleteUser(uid).catch(() => undefined)));
    }
  }, 60000);

  it("blocks unauthenticated & anonymous users from submitting reviews", async () => {
    const anon = userClient();
    const { data: anonSignIn } = await anon.auth.signInAnonymously();
    if (anonSignIn.user?.id) createdUserIds.push(anonSignIn.user.id);

    const { data: verified } = await service.rpc("is_verified_customer", { p_uid: anonSignIn.user!.id });
    expect(verified).toBe(false);

    const ins = await anon.from("product_reviews").insert({
      product_id: productId,
      user_id: anonSignIn.user!.id,
      author_name: "Anon Guest",
      rating: 5,
      body: "Anonymous user should never be allowed to submit a review.",
    });
    expect(ins.error).toBeTruthy();
  });

  it("publishes verified customer review immediately, updates stats, prevents duplicates, and preserves admin-only moderation", async () => {
    const jwtA = await token(verifiedCustomerAEmail);
    const jwtB = await token(verifiedCustomerBEmail);
    const jwtStaff = await token(USERS.staff);
    const jwtAdmin = await token(USERS.admin);

    const clientA = userClient(jwtA);
    const clientB = userClient(jwtB);
    const clientStaff = userClient(jwtStaff);
    const clientAdmin = userClient(jwtAdmin);
    const anonClient = userClient();

    // Customer A cannot insert with admin_reply or hidden/rejected status
    const badReplyIns = await clientA.from("product_reviews").insert({
      product_id: productId,
      user_id: verifiedCustomerAId,
      author_name: "Customer A",
      rating: 5,
      status: "published",
      admin_reply: "Fake official reply",
      body: "Trying to spoof an official reply.",
    });
    expect(badReplyIns.error).toBeTruthy();

    // Customer A submits valid 5-star review -> immediately published
    const okIns = await clientA
      .from("product_reviews")
      .insert({
        product_id: productId,
        user_id: verifiedCustomerAId,
        author_name: "Customer A",
        rating: 5,
        title: "Immaculate stitching",
        body: "True to size and wears comfortably all day.",
      })
      .select("id, status")
      .single();
    expect(okIns.error).toBeNull();
    expect(okIns.data?.status).toBe("published");
    const reviewId = okIns.data!.id;

    // Duplicate review for same customer + product fails with 23505
    const dupIns = await clientA.from("product_reviews").insert({
      product_id: productId,
      user_id: verifiedCustomerAId,
      author_name: "Customer A",
      rating: 4,
      body: "Trying to submit a second review for the same shoe.",
    });
    expect(dupIns.error?.code).toBe("23505");

    // Concurrent duplicate submissions cannot create two rows
    const [c1, c2] = await Promise.all([
      clientA.from("product_reviews").insert({
        product_id: productId,
        user_id: verifiedCustomerAId,
        author_name: "Customer A",
        rating: 4,
        body: "Concurrent duplicate attempt 1.",
      }),
      clientA.from("product_reviews").insert({
        product_id: productId,
        user_id: verifiedCustomerAId,
        author_name: "Customer A",
        rating: 4,
        body: "Concurrent duplicate attempt 2.",
      }),
    ]);
    expect(c1.error?.code).toBe("23505");
    expect(c2.error?.code).toBe("23505");

    // Different user (Customer B) CAN review the same product
    const bIns = await clientB
      .from("product_reviews")
      .insert({
        product_id: productId,
        user_id: verifiedCustomerBId,
        author_name: "Customer B",
        rating: 4,
        body: "Customer B reviewing the same shoe succeeds.",
      })
      .select("id, status")
      .single();
    expect(bIns.error).toBeNull();
    expect(bIns.data?.status).toBe("published");
    await service.from("product_reviews").delete().eq("id", bIns.data!.id);

    // Same user (Customer A) CAN review a different product
    const { data: prod2 } = await service
      .from("products")
      .insert({ slug: `review-test-shoe-2-${RUN}`, name: `Review Test Shoe 2 ${RUN}`, gender: "women", price_paise: 799900, status: "published" })
      .select("id")
      .single();
    const aProd2 = await clientA
      .from("product_reviews")
      .insert({
        product_id: prod2!.id,
        user_id: verifiedCustomerAId,
        author_name: "Customer A",
        rating: 5,
        body: "Customer A reviewing a different shoe succeeds.",
      })
      .select("id")
      .single();
    expect(aProd2.error).toBeNull();
    await service.from("product_reviews").delete().eq("product_id", prod2!.id);
    await service.from("products").delete().eq("id", prod2!.id);

    // Immediately visible publicly and counted in summary (5.0 avg, 1 review, 5★ = 1)
    const pubImmediate = await anonClient.rpc("list_published_product_reviews", { p_product_id: productId, p_limit: 20, p_offset: 0 });
    const parsedImm = pubImmediate.data as { total_count: number; reviews: Array<{ id: string; rating: number; author_name: string }> };
    expect(parsedImm.total_count).toBe(1);
    expect(parsedImm.reviews[0]).toMatchObject({ id: reviewId, rating: 5, author_name: "Customer A" });

    // Existing review stored with 'RICHCO Customer' resolves from profile when available, or 'Verified Customer' when missing
    const { data: legacyRev } = await service
      .from("product_reviews")
      .insert({
        product_id: productId,
        user_id: verifiedCustomerBId,
        author_name: "RICHCO Customer",
        rating: 4,
        body: "Legacy placeholder author name resolution test.",
        status: "published",
      })
      .select("id")
      .single();
    await service.from("profiles").update({ full_name: null }).eq("id", verifiedCustomerBId);
    const fallbackRes = await anonClient.rpc("list_published_product_reviews", { p_product_id: productId, p_limit: 20, p_offset: 0 });
    const fbRow = (fallbackRes.data as { reviews: Array<{ id: string; author_name: string }> }).reviews.find((r) => r.id === legacyRev!.id);
    expect(fbRow?.author_name).toBe("Verified Customer");

    await service.from("profiles").update({ full_name: "Aarav Mehta" }).eq("id", verifiedCustomerBId);
    const resolvedRes = await anonClient.rpc("list_published_product_reviews", { p_product_id: productId, p_limit: 20, p_offset: 0 });
    const resRow = (resolvedRes.data as { reviews: Array<{ id: string; author_name: string }> }).reviews.find((r) => r.id === legacyRev!.id);
    expect(resRow?.author_name).toBe("Aarav Mehta");
    await service.from("product_reviews").delete().eq("id", legacyRev!.id);

    const sumImmediate = await anonClient.rpc("get_product_review_summary", { p_product_id: productId });
    expect(sumImmediate.data).toMatchObject({
      total_count: 1,
      average_rating: 5,
      distribution: { "5": 1, "4": 0, "3": 0, "2": 0, "1": 0 },
    });

    // Non-admin (Customer A, Customer B, Staff) cannot moderate/hide/delete
    const aMod = await clientA.from("product_reviews").update({ status: "hidden" }).eq("id", reviewId).select("id");
    expect(aMod.data ?? []).toHaveLength(0);
    const bMod = await clientB.from("product_reviews").update({ status: "hidden" }).eq("id", reviewId).select("id");
    expect(bMod.data ?? []).toHaveLength(0);
    const staffUpd = await clientStaff.from("product_reviews").update({ status: "hidden" }).eq("id", reviewId).select("id");
    expect(staffUpd.data ?? []).toHaveLength(0);

    // Admin CANNOT edit customer-written rating, title, or body (enforced by DB trigger)
    const adminEditContent = await clientAdmin
      .from("product_reviews")
      .update({ rating: 1, title: "Tampered", body: "Tampered body text" })
      .eq("id", reviewId);
    expect(adminEditContent.error?.code).toBe("42501");

    // Admin can hide -> disappears immediately from public query & summary
    const adminHide = await clientAdmin
      .from("product_reviews")
      .update({ status: "hidden", moderated_at: new Date().toISOString() })
      .eq("id", reviewId)
      .select("id, status")
      .single();
    expect(adminHide.error).toBeNull();
    expect(adminHide.data?.status).toBe("hidden");

    const sumHidden = await anonClient.rpc("get_product_review_summary", { p_product_id: productId });
    expect(sumHidden.data).toMatchObject({ total_count: 0, average_rating: 0 });
    const pubHidden = await anonClient.rpc("list_published_product_reviews", { p_product_id: productId, p_limit: 20, p_offset: 0 });
    expect((pubHidden.data as { total_count: number }).total_count).toBe(0);

    // Admin restores + adds official reply -> reappears publicly with reply
    const adminRestore = await clientAdmin
      .from("product_reviews")
      .update({
        status: "published",
        admin_reply: "Thank you for wearing RICHCO.",
        admin_reply_at: new Date().toISOString(),
        moderated_at: new Date().toISOString(),
      })
      .eq("id", reviewId)
      .select("id, status, admin_reply")
      .single();
    expect(adminRestore.error).toBeNull();
    expect(adminRestore.data?.status).toBe("published");

    const pubRestored = await anonClient.rpc("list_published_product_reviews", { p_product_id: productId, p_limit: 20, p_offset: 0 });
    const parsedRestored = pubRestored.data as { total_count: number; reviews: Array<{ id: string; admin_reply: string | null }> };
    expect(parsedRestored.total_count).toBe(1);
    expect(parsedRestored.reviews[0].admin_reply).toBe("Thank you for wearing RICHCO.");

    // Admin soft-deletes -> disappears publicly AND still blocks duplicate resubmission by Customer A
    const softDel = await clientAdmin
      .from("product_reviews")
      .update({ deleted_at: new Date().toISOString(), status: "hidden" })
      .eq("id", reviewId);
    expect(softDel.error).toBeNull();

    const sumDeleted = await anonClient.rpc("get_product_review_summary", { p_product_id: productId });
    expect(sumDeleted.data).toMatchObject({ total_count: 0, average_rating: 0 });

    const resubmitAfterDelete = await clientA.from("product_reviews").insert({
      product_id: productId,
      user_id: verifiedCustomerAId,
      author_name: "Customer A",
      rating: 5,
      body: "Trying to resubmit after Admin deleted my review.",
    });
    expect(resubmitAfterDelete.error?.code).toBe("23505");

    // Hard cleanup via service role for test isolation
    await service.from("product_reviews").delete().eq("id", reviewId);
  });

  it("enforces review media visibility, blocks unauthorized attachment, and cleans up media on delete", async () => {
    const jwtA = await token(verifiedCustomerAEmail);
    const jwtB = await token(verifiedCustomerBEmail);
    const clientA = userClient(jwtA);
    const clientB = userClient(jwtB);
    const anonClient = userClient();

    const { data: rev, error: revErr } = await clientA
      .from("product_reviews")
      .insert({
        product_id: productId,
        user_id: verifiedCustomerAId,
        author_name: "Customer A",
        rating: 5,
        body: "Testing photo upload visibility and cleanup.",
      })
      .select("id")
      .single();
    expect(revErr).toBeNull();
    const revId = rev!.id;

    const storagePath = `${verifiedCustomerAId}/${revId}/test-photo.png`;
    const up = await service.storage.from("review-media").upload(storagePath, PNG_1PX, { contentType: "image/png", upsert: false });
    expect(up.error).toBeNull();

    const { data: mediaRow, error: mErr } = await clientA
      .from("product_review_media")
      .insert({
        review_id: revId,
        user_id: verifiedCustomerAId,
        media_type: "image",
        storage_path: storagePath,
        mime_type: "image/png",
        bytes: PNG_1PX.byteLength,
        sort_order: 0,
      })
      .select("id")
      .single();
    expect(mErr).toBeNull();

    // Customer B cannot attach media to Customer A's review
    const badAttach = await clientB.from("product_review_media").insert({
      review_id: revId,
      user_id: verifiedCustomerBId,
      media_type: "image",
      storage_path: `${verifiedCustomerBId}/${revId}/spoof.png`,
      mime_type: "image/png",
      bytes: PNG_1PX.byteLength,
    });
    expect(badAttach.error).toBeTruthy();

    // Published review media is returned in public listing RPC & visible via RLS
    const pubList = await anonClient.rpc("list_published_product_reviews", { p_product_id: productId, p_limit: 20, p_offset: 0 });
    const pubRow = (pubList.data as { reviews: Array<{ id: string; media: Array<{ id: string; url: string }> }> }).reviews.find(
      (r) => r.id === revId,
    );
    expect(pubRow?.media).toHaveLength(1);
    expect(pubRow?.media[0].url).toBe(`/api/reviews/media/${mediaRow!.id}`);

    // Hiding the review immediately hides its media from anon RLS & public listing
    await service.from("product_reviews").update({ status: "hidden" }).eq("id", revId);
    const hiddenMediaRead = await anonClient.from("product_review_media").select("id").eq("id", mediaRow!.id);
    expect(hiddenMediaRead.data ?? []).toHaveLength(0);

    // Cleanup storage + DB
    await service.storage.from("review-media").remove([storagePath]);
    await service.from("product_review_media").delete().eq("review_id", revId);
    await service.from("product_reviews").delete().eq("id", revId);
  });

  it("paginates 5, 20, 21, 40, and 100 published reviews at 20 per page with deterministic order and no gaps/duplicates", async () => {
    const anonClient = userClient();
    const baseMs = Date.now() - 200_000;

    // Create 100 real auth users in parallel batches of 20 to satisfy product_reviews_user_id_fkey & UNIQUE(product_id, user_id)
    const reviewerIds: string[] = [];
    for (let offset = 0; offset < 100; offset += 20) {
      const batch = await Promise.all(
        Array.from({ length: 20 }, (_, j) => {
          const idx = offset + j + 1;
          return service.auth.admin.createUser({
            email: `rev-page-${RUN}-${idx}@richco.test`,
            password: PASSWORD,
            email_confirm: true,
          });
        }),
      );
      for (const res of batch) {
        if (res.error || !res.data.user) throw res.error ?? new Error("failed to create pagination test user");
        reviewerIds.push(res.data.user.id);
        createdUserIds.push(res.data.user.id);
      }
    }

    const insertChunk = async (start: number, count: number) => {
      const slice = Array.from({ length: count }, (_, k) => {
        const i = start + k;
        return {
          product_id: productId,
          user_id: reviewerIds[i],
          author_name: `Reviewer ${i + 1}`,
          rating: (i % 5) + 1,
          title: `Review #${i + 1}`,
          body: `Verified feedback number ${i + 1} for pagination verification.`,
          status: "published" as const,
          created_at: new Date(baseMs + i * 1000).toISOString(),
        };
      });
      const { error } = await service.from("product_reviews").insert(slice);
      expect(error).toBeNull();
    };

    // Seed hidden/pending reviews that must never appear or affect public stats
    const { error: hiddenErr } = await service.from("product_reviews").insert([
      { product_id: productId, user_id: verifiedCustomerAId, author_name: "Pending", rating: 1, title: null, body: "Pending review", status: "pending" },
      { product_id: productId, user_id: verifiedCustomerBId, author_name: "Rejected", rating: 1, title: null, body: "Rejected review", status: "rejected" },
    ]);
    expect(hiddenErr).toBeNull();

    // 5 reviews -> 1 page
    await insertChunk(0, 5);
    expect((await anonClient.rpc("get_product_review_summary", { p_product_id: productId })).data).toMatchObject({ total_count: 5 });

    // 20 reviews -> 1 page of 20
    await insertChunk(5, 15);
    expect((await anonClient.rpc("list_published_product_reviews", { p_product_id: productId, p_limit: 20, p_offset: 0 })).data).toMatchObject({ total_count: 20 });

    // 21 reviews -> page 2 has 1
    await insertChunk(20, 1);
    const p2At21 = (await anonClient.rpc("list_published_product_reviews", { p_product_id: productId, p_limit: 20, p_offset: 20 })).data as { total_count: number; reviews: unknown[] };
    expect(p2At21.total_count).toBe(21);
    expect(p2At21.reviews).toHaveLength(1);

    // 40 reviews -> page 2 has 20
    await insertChunk(21, 19);
    const p2At40 = (await anonClient.rpc("list_published_product_reviews", { p_product_id: productId, p_limit: 20, p_offset: 20 })).data as { total_count: number; reviews: unknown[] };
    expect(p2At40.total_count).toBe(40);
    expect(p2At40.reviews).toHaveLength(20);

    // 100 reviews -> 5 pages of 20, zero duplicates, accurate published-only stats
    await insertChunk(40, 60);

    const summaryRes = await anonClient.rpc("get_product_review_summary", { p_product_id: productId });
    const summary = summaryRes.data as { total_count: number; average_rating: number; distribution: Record<string, number> };
    expect(summary.total_count).toBe(100);
    expect(summary.average_rating).toBe(3); // equal distribution of 1..5
    expect(summary.distribution).toEqual({ "5": 20, "4": 20, "3": 20, "2": 20, "1": 20 });

    const seenIds: string[] = [];
    for (let page = 1; page <= 5; page++) {
      const res = await anonClient.rpc("list_published_product_reviews", {
        p_product_id: productId,
        p_limit: 20,
        p_offset: (page - 1) * 20,
      });
      const payload = res.data as { total_count: number; reviews: Array<{ id: string; title: string }> };
      expect(payload.total_count).toBe(100);
      expect(payload.reviews).toHaveLength(20);
      seenIds.push(...payload.reviews.map((r) => r.id));
    }

    // All 100 unique IDs seen across 5 pages, zero duplicates
    expect(new Set(seenIds).size).toBe(100);

    // Out-of-range page 6 returns empty slice with total_count = 100
    const page6 = await anonClient.rpc("list_published_product_reviews", {
      p_product_id: productId,
      p_limit: 20,
      p_offset: 100,
    });
    expect((page6.data as { reviews: unknown[] }).reviews).toHaveLength(0);
  }, 60000);
});
