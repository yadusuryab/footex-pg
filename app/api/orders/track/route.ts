import { NextRequest, NextResponse } from "next/server";
import { client } from "@/sanityClient";

export const dynamic = "force-dynamic";

const normalize = (v: string) =>
  v.replace(/[\s-]/g, "").replace(/^(\+91|0)/, "");

const QUERY = `*[_type == "order" && (contact1 == $contact1 || contact1 match $contactPattern)] | order(createdAt desc) {
  orderId,
  items[]{
    productName,
    size,
    price,
    isFreeItem,
    "productId": product._ref,
    "rawImage": imageUrl,
    "imageAsset": imageUrl.asset->url,
    "shoe": product->
  },
  customerName,
  contact1,
  address,
  district,
  state,
  pincode,
  landmark,
  shippingMethod,
  shoeCleanerAddon,
  freeSocksOffer,
  customAddons,
  subtotal,
  shippingCharge,
  totalAmount,
  expectedDeliveryLabel,
  paymentStatus,
  fulfillmentStatus,
  createdAt
}`;

// Resolve an image URL from a shoe document (adjust to your real field name)
const pickImage = (s: any): string | null => {
  if (!s) return null;
  const v = s.images?.[0] ?? s.image ?? s.mainImage;
  if (!v) return null;
  if (typeof v === "string") return v;
  return v.asset?.url ?? null;
};

export async function GET(request: NextRequest) {
  const contact1 = request.nextUrl.searchParams.get("contact1")?.trim();
  const pincode = request.nextUrl.searchParams.get("pincode")?.trim();

  if (!contact1) {
    return NextResponse.json({ error: "Missing contact1" }, { status: 400 });
  }

  const phone = normalize(contact1);

  if (!/^\d{10}$/.test(phone)) {
    return NextResponse.json(
      { error: "Enter a valid 10-digit phone number" },
      { status: 400 },
    );
  }

  try {
    const orders = await client.fetch(QUERY, {
      contact1: phone,
      contactPattern: `*${phone}`,
    });

    const filtered = (orders ?? []).filter(
      (o: any) =>
        normalize(String(o.contact1 ?? "")) === phone &&
        (!pincode || String(o.pincode ?? "").trim() === pincode),
    );

    if (!filtered.length) {
      return NextResponse.json({ error: "No orders found" }, { status: 404 });
    }

    const withImages = filtered.map((o: any) => ({
      ...o,
      items: (o.items ?? []).map(
        ({ rawImage, imageAsset, shoe, ...it }: any) => ({
          ...it,
          imageUrl:
            imageAsset ??
            (typeof rawImage === "string" ? rawImage : null) ??
            pickImage(shoe),
        }),
      ),
    }));

    return NextResponse.json({ orders: withImages });
  } catch (err) {
    console.error("Order tracking error:", err);
    return NextResponse.json({ error: "Lookup failed" }, { status: 500 });
  }
}