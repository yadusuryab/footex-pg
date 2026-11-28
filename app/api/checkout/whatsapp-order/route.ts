import { NextRequest, NextResponse } from "next/server";
import { serverClient } from "@/lib/sanity-server";
import { priceCart, generateOrderId } from "@/lib/checkout-pricing";
import { validateCustomer } from "@/lib/checkout-validation";
import { getShippingBreakdown } from "@/lib/checkout-shipping";
import { resolveCustomAddons } from "@/lib/checkout-addons";

export const runtime = "nodejs";

// Only enabled when this deployment runs in WhatsApp mode (offer.footex.in).
// Place at: app/api/checkout/whatsapp-order/route.ts
export async function POST(req: NextRequest) {
  if (process.env.NEXT_PUBLIC_CHECKOUT_MODE !== "whatsapp") {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const { lines, customerDetails, shippingMethod, addShoeCleaner, freeSocksOffer } =
      body ?? {};
    const offerType: "one-pair" | "two-pair" =
      body?.offerType === "one-pair" ? "one-pair" : "two-pair";

    if (!Array.isArray(lines) || lines.length === 0) {
      return NextResponse.json({ error: "Cart is empty" }, { status: 400 });
    }
    if (shippingMethod !== "online" && shippingMethod !== "cod") {
      return NextResponse.json({ error: "Invalid shipping method" }, { status: 400 });
    }
    const custErrors = validateCustomer(customerDetails ?? {});
    if (custErrors.length) {
      return NextResponse.json(
        { error: "Invalid customer details", details: custErrors },
        { status: 400 },
      );
    }

    // Same server-side pricing as the gateway create-order route.
    // IMPORTANT: mirror exactly how create-order calls priceCart so the
    // totals match between the two modes.
    const priced = await priceCart(serverClient, lines, {
      shippingMethod,
      addShoeCleaner: !!addShoeCleaner,
      offerType,
      state: customerDetails.state,
    } as any);

    // Custom add-ons: prices always come from Sanity, never the client
    const addons = await resolveCustomAddons(serverClient, body.customAddonKeys);
    if (addons.missing) {
      return NextResponse.json(
        { error: "An add-on in your cart is no longer available. Please review your order." },
        { status: 400 },
      );
    }

    // Shipping uses the same helper as the client + gateway route
    // (offer type, COD vs prepaid, Kerala vs outside).
    const shippingCharge = getShippingBreakdown({
      offerType,
      shippingMethod,
      state: customerDetails.state,
    }).total;

    // If your priceCart already includes the shoe cleaner in totalAmount,
    // use: priced.totalAmount - priced.shippingCharge instead of the line below.
    const cleanerCharge = Number((priced as any).cleanerCharge ?? 0);
    const totalAmount =
      priced.subtotal + cleanerCharge + shippingCharge + addons.total;

    // "WA-" prefix marks WhatsApp orders (filterable in admin, no schema change)
    const orderId = `WA-${generateOrderId()}`;
    const created = await serverClient.create({
      _type: "order",
      orderId,
      offerType,
      items: priced.items.map((it: any) => ({
        _key: it.productId + it.size,
        _type: "orderItem",
        productId: it.productId,
        productName: it.productName,
        imageUrl: it.imageUrl,
        size: it.size,
        price: it.price,
        isFreeItem: it.isFreeItem,
      })),
      customerName: customerDetails.name,
      instagramId: customerDetails.instagramId || "",
      contact1: customerDetails.contact1,
      contact2: customerDetails.contact2 || "",
      address: customerDetails.address,
      district: customerDetails.district,
      state: customerDetails.state,
      pincode: customerDetails.pincode,
      landmark: customerDetails.landmark || "",
      shippingMethod,
      shoeCleanerAddon: !!addShoeCleaner,
      freeSocksOffer: !!freeSocksOffer,
      customAddons: addons.items.map((a: any) => ({
        _key: a._key,
        _type: "orderAddon",
        title: a.title,
        price: a.price,
      })),
      customAddonsTotal: addons.total,
      subtotal: priced.subtotal,
      shippingCharge,
      totalAmount,
      expectedDeliveryLabel: body.expectedDeliveryLabel || "",
      paymentStatus: "pending",
      fulfillmentStatus: "pending",
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({
      orderId: created._id,
      humanOrderId: orderId,
      subtotal: priced.subtotal,
      shippingCharge,
      customAddons: addons.items,
      customAddonsTotal: addons.total,
      totalAmount,
    });
  } catch (e: any) {
    console.error("[checkout/whatsapp-order]", e);
    return NextResponse.json(
      { error: e.message || "Could not create order" },
      { status: 500 },
    );
  }
}