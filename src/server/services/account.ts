import "server-only";
import { z } from "zod";
import { dbError } from "../http";
import type { Db } from "../repositories/db";

const text = (max: number) => z.string().trim().max(max);
export const profileInput = z.object({
  full_name: text(200).min(1),
  marketing_opt_in: z.boolean().default(false),
});
export const addressInput = z.object({
  label: text(40).nullish().transform((v) => v || null),
  recipient_name: text(200).min(1),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, "invalid phone"),
  line1: text(300).min(1), line2: text(300).nullish().transform((v) => v || null),
  city: text(100).min(1), state: text(100).min(1),
  postal_code: z.string().trim().regex(/^[0-9]{6}$/, "6-digit PIN code"),
  is_default: z.boolean().default(false),
});

export async function getProfile(db: Db, userId: string) {
  const { data, error } = await db.from("profiles").select("full_name, phone, phone_e164, phone_verified_at, marketing_opt_in").eq("id", userId).maybeSingle();
  if (error) throw dbError(error);
  return data;
}
export async function updateProfile(db: Db, userId: string, input: z.infer<typeof profileInput>) {
  // Unverified phone updates are blocked at both service and DB levels; phone changes require OTP verification.
  const { data, error } = await db.from("profiles").update({ full_name: input.full_name, marketing_opt_in: input.marketing_opt_in }).eq("id", userId).select("full_name, phone, phone_e164, phone_verified_at, marketing_opt_in").maybeSingle();
  if (error) throw dbError(error);
  return data;
}
export async function listAddresses(db: Db) {
  const { data, error } = await db.from("addresses").select("*").order("is_default", { ascending: false }).order("created_at");
  if (error) throw dbError(error);
  return data;
}
export async function createAddress(db: Db, userId: string, input: z.infer<typeof addressInput>) {
  const { data, error } = await db.from("addresses").insert({ ...input, user_id: userId }).select().single();
  if (error) throw dbError(error);
  return data;
}
export async function updateAddress(db: Db, id: string, input: z.infer<typeof addressInput>) {
  const { data, error } = await db.from("addresses").update(input).eq("id", id).select().maybeSingle();   // RLS: only own rows match
  if (error) throw dbError(error);
  return data;
}
export async function deleteAddress(db: Db, id: string) {
  const { data, error } = await db.from("addresses").delete().eq("id", id).select("id");
  if (error) throw dbError(error);
  return (data ?? []).length > 0;
}