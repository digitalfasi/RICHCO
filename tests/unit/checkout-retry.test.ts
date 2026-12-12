import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/format", () => ({ formatMoney: (p: number) => `₹${p}` }));
vi.mock("../../src/components/account/api", () => ({ post: vi.fn() }));
vi.mock("../../src/components/Img", () => ({ Img: () => null }));
vi.mock("../../src/components/StoreProvider", () => ({ useStore: () => ({ cart: { items: [], subtotalPaise: 0, wishlist: [] }, loaded: true, refresh: vi.fn(), toast: vi.fn() }) }));
vi.mock("../../src/components/checkout/razorpay", () => ({ openCheckout: vi.fn() }));

import { buildCartSignature } from "../../src/components/checkout/CheckoutFlow";

describe("CheckoutFlow buildCartSignature", () => {
  it("produces identical signatures regardless of item array order", () => {
    const a = [
      { variantId: "v-b", quantity: 1, unitPaise: 849900 },
      { variantId: "v-a", quantity: 2, unitPaise: 899900 },
    ];
    const b = [
      { variantId: "v-a", quantity: 2, unitPaise: 899900 },
      { variantId: "v-b", quantity: 1, unitPaise: 849900 },
    ];
    expect(buildCartSignature(a)).toBe(buildCartSignature(b));
  });

  it("changes signature when items/quantities/prices change even if subtotal is equal", () => {
    const sig1 = buildCartSignature([
      { variantId: "v-a", quantity: 1, unitPaise: 500000 },
      { variantId: "v-b", quantity: 1, unitPaise: 500000 },
    ]);
    const sig2 = buildCartSignature([
      { variantId: "v-a", quantity: 2, unitPaise: 500000 },
    ]);
    const sig3 = buildCartSignature([
      { variantId: "v-a", quantity: 1, unitPaise: 600000 },
      { variantId: "v-b", quantity: 1, unitPaise: 400000 },
    ]);
    expect(sig1).not.toBe(sig2);
    expect(sig1).not.toBe(sig3);
  });
});
