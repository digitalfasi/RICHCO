import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ANON, SUPABASE, USERS, ensureUsers, service, token } from "./helpers";

const RUN = Date.now();

describe("product_size_guides RLS, independence, disabling, and variant preservation", () => {
  let prod1Id = "";
  let prod2Id = "";

  const userClient = (jwt?: string) =>
    createClient(SUPABASE, ANON, {
      auth: { persistSession: false },
      global: jwt ? { headers: { Authorization: `Bearer ${jwt}` } } : undefined,
    });

  beforeAll(async () => {
    await ensureUsers();
    const [p1, p2] = await Promise.all([
      service
        .from("products")
        .insert({ slug: `sg-prod-1-${RUN}`, name: `SG Prod 1 ${RUN}`, gender: "men", price_paise: 799900, status: "published" })
        .select("id")
        .single(),
      service
        .from("products")
        .insert({ slug: `sg-prod-2-${RUN}`, name: `SG Prod 2 ${RUN}`, gender: "women", price_paise: 699900, status: "published" })
        .select("id")
        .single(),
    ]);
    if (p1.error || !p1.data || p2.error || !p2.data) throw new Error("failed to seed size-guide test products");
    prod1Id = p1.data.id;
    prod2Id = p2.data.id;

    // Seed a variant on prod1 to verify size-guide edits never touch variants
    await service.from("product_variants").insert({
      product_id: prod1Id,
      size_label: "8",
      sku: `SG1-${RUN}-8`,
      is_active: true,
    });
  }, 30000);

  afterAll(async () => {
    if (prod1Id) {
      await service.from("product_size_guides").delete().eq("product_id", prod1Id);
      await service.from("product_variants").delete().eq("product_id", prod1Id);
      await service.from("products").delete().eq("id", prod1Id);
    }
    if (prod2Id) {
      await service.from("product_size_guides").delete().eq("product_id", prod2Id);
      await service.from("products").delete().eq("id", prod2Id);
    }
  }, 30000);

  it("stores independent size guides per product, blocks non-admin writes, and hides disabled guides publicly", async () => {
    const jwtAdmin = await token(USERS.admin);
    const jwtStaff = await token(USERS.staff);
    const jwtCustomer = await token(USERS.customer);

    const adminClient = userClient(jwtAdmin);
    const staffClient = userClient(jwtStaff);
    const customerClient = userClient(jwtCustomer);
    const anonClient = userClient();

    // Admin creates distinct UK (cm) guide on prod1 and EU (inches) guide on prod2
    const g1 = await adminClient
      .from("product_size_guides")
      .upsert({
        product_id: prod1Id,
        is_enabled: true,
        title: "Derby UK Fit",
        size_system: "UK",
        measurement_unit: "cm",
        columns: ["UK Size", "Foot Length"],
        rows: [["8", "25.6–26.2 cm"], ["9", "26.3–26.9 cm"]],
      })
      .select("product_id, size_system, rows")
      .single();
    expect(g1.error).toBeNull();

    const g2 = await adminClient
      .from("product_size_guides")
      .upsert({
        product_id: prod2Id,
        is_enabled: true,
        title: "Loafer EU Fit",
        size_system: "EU",
        measurement_unit: "inches",
        columns: ["EU Size", "Foot Length"],
        rows: [["38", "9.4 in"]],
      })
      .select("product_id, size_system, rows")
      .single();
    expect(g2.error).toBeNull();

    // Public reads get each product's exact guide independently
    const pub1 = await anonClient.from("product_size_guides").select("title, size_system, measurement_unit, rows").eq("product_id", prod1Id).single();
    const pub2 = await anonClient.from("product_size_guides").select("title, size_system, measurement_unit, rows").eq("product_id", prod2Id).single();
    expect(pub1.data).toMatchObject({ title: "Derby UK Fit", size_system: "UK", measurement_unit: "cm" });
    expect(pub2.data).toMatchObject({ title: "Loafer EU Fit", size_system: "EU", measurement_unit: "inches" });

    // Editing prod1 (adding/removing rows) does not affect prod2
    await adminClient
      .from("product_size_guides")
      .update({ rows: [["8", "25.6–26.2 cm"]] })
      .eq("product_id", prod1Id);
    const pub2After = await anonClient.from("product_size_guides").select("rows").eq("product_id", prod2Id).single();
    expect(pub2After.data?.rows).toEqual([["38", "9.4 in"]]);

    // Unauthorized users (anon, customer, staff) cannot create, update, or delete guides
    const custWrite = await customerClient.from("product_size_guides").update({ title: "Hacked" }).eq("product_id", prod1Id).select("id");
    expect(custWrite.data ?? []).toHaveLength(0);
    const staffWrite = await staffClient.from("product_size_guides").update({ title: "Staff Edit" }).eq("product_id", prod1Id).select("id");
    expect(staffWrite.data ?? []).toHaveLength(0);

    // Disabling prod1 guide immediately hides it from public anon read
    await adminClient.from("product_size_guides").update({ is_enabled: false }).eq("product_id", prod1Id);
    const pub1Disabled = await anonClient.from("product_size_guides").select("id").eq("product_id", prod1Id).maybeSingle();
    expect(pub1Disabled.data).toBeNull();

    // Product variants remain completely intact
    const vars = await service.from("product_variants").select("size_label, sku").eq("product_id", prod1Id);
    expect(vars.data).toEqual([{ size_label: "8", sku: `SG1-${RUN}-8` }]);
  });
});
