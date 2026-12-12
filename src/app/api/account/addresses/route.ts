import { customerRoute } from "@/server/customer";
import { json } from "@/server/http";
import { addressInput, createAddress, listAddresses } from "@/server/services/account";

export const GET = customerRoute({}, async (c) => ({ addresses: await listAddresses(c.db) }));
export const POST = customerRoute({ mutate: true }, async (c, req) => json(await createAddress(c.db, c.userId, addressInput.parse(await req.json())), 201));