"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import {
  Search,
  Package,
  Truck,
  CheckCircle2,
  Clock,
  XCircle,
  MapPin,
  Loader2,
  Link as LinkIcon,
  Check,
  MessageCircle,
  User,
  Copy,
  Gift,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

// 👇 Adjust this path to wherever your site config file lives
import { site } from "@/lib/site-config";

interface OrderItem {
  productName: string;
  productId?: string;
  size?: string;
  price: number;
  isFreeItem?: boolean;
  imageUrl?: string | null;
}

interface Order {
  orderId: string;
  items: OrderItem[];
  customerName: string;
  contact1: string;
  address: string;
  district: string;
  state: string;
  pincode: string;
  landmark?: string;
  shippingMethod?: string;
  shoeCleanerAddon?: boolean;
  freeSocksOffer?: boolean;
  subtotal: number;
  shippingCharge: number;
  totalAmount: number;
  expectedDeliveryLabel?: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  createdAt: string;
}

const STEPS = [
  { key: "pending", label: "Placed", icon: Clock },
  { key: "processing", label: "Preparing", icon: Package },
  { key: "shipped", label: "Shipped", icon: Truck },
  { key: "delivered", label: "Delivered", icon: CheckCircle2 },
];

function stepIndex(status: string) {
  const idx = STEPS.findIndex((s) => s.key === status?.toLowerCase());
  return idx === -1 ? 0 : idx;
}

function statusBadgeVariant(
  status: string,
): "default" | "secondary" | "destructive" | "outline" {
  const s = status?.toLowerCase();
  if (s === "delivered") return "default";
  if (s === "cancelled" || s === "failed") return "destructive";
  if (s === "shipped" || s === "processing") return "secondary";
  return "outline";
}

// Only paid orders are shown (hides pending / failed payments)
function isPaid(order: Order) {
  return order.paymentStatus?.toLowerCase() === "paid";
}

// WhatsApp needs country code + number, digits only.
function getWhatsAppNumber() {
  const digits = String(site.social?.whatsapp ?? site.phone ?? "").replace(
    /\D/g,
    "",
  );
  return digits.length === 10 ? `91${digits}` : digits;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatPrice(n: number) {
  return `₹${Number(n ?? 0).toLocaleString("en-IN")}`;
}

// Product links: https://footex.in/p/<productId>
const SITE_URL = "https://footex.in";
const PRODUCT_PATH = "/p/";

function productPath(item: OrderItem) {
  if (!item.productId) return null;
  // Strip Sanity's draft prefix if present so the link never breaks
  const id = item.productId.replace(/^drafts\./, "");
  return `${PRODUCT_PATH}${id}`;
}

function productUrl(item: OrderItem) {
  const path = productPath(item);
  return path ? `${SITE_URL}${path}` : null;
}

// Resize Sanity CDN images on the fly (smaller, faster, sharper on retina).
function sizedImage(url: string, size: number) {
  if (!url.includes("cdn.sanity.io")) return url;
  const px = size * 2; // 2x for retina screens
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}w=${px}&h=${px}&fit=crop&auto=format&q=80`;
}

// Builds a wa.me link with the order details pre-filled as the message.
function buildWhatsAppLink(order: Order) {
  const itemLines = order.items
    .map((it, i) => {
      const url = productUrl(it);
      return [
        `Pair ${i + 1}: ${it.productName}${it.size ? ` (Size ${it.size})` : ""}${
          it.isFreeItem ? " - FREE" : ` - ₹${it.price}`
        }`,
        url,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");

  const message = [
    `Hi ${site.name}! I need help with my order.`,
    ``,
    `Order ID: ${order.orderId}`,
    `Name: ${order.customerName}`,
    `Date: ${formatDate(order.createdAt)}`,
    `Status: ${order.fulfillmentStatus}`,
    `Total: ₹${order.totalAmount}`,
    ``,
    `Items:`,
    itemLines,
  ].join("\n");

  return `https://wa.me/${getWhatsAppNumber()}?text=${encodeURIComponent(message)}`;
}

// Perforated divider — the "tear line" on a shipping manifest / receipt.
function Perforation() {
  return (
    <div
      className="h-px w-full my-5"
      style={{
        backgroundImage:
          "repeating-linear-gradient(to right, var(--border) 0 6px, transparent 6px 14px)",
      }}
    />
  );
}

// Product thumbnail with graceful fallback if the image is missing or broken.
function ProductThumb({
  item,
  size,
  className = "",
}: {
  item: OrderItem;
  size: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const showImage = item.imageUrl && !failed;

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-lg border bg-muted ${className}`}
      style={{ width: size, height: size }}
    >
      {showImage ? (
        <img
          src={sizedImage(item.imageUrl as string, size)}
          alt={item.productName}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <Package className="h-1/3 w-1/3 text-muted-foreground" />
        </div>
      )}
    </div>
  );
}

// Overlapping stack of product images shown in the collapsed order header.
function ThumbStack({ items }: { items: OrderItem[] }) {
  const visible = items.slice(0, 3);
  const extra = items.length - visible.length;

  return (
    <div className="flex items-center shrink-0">
      {visible.map((item, i) => (
        <ProductThumb
          key={i}
          item={item}
          size={44}
          className={`ring-2 ring-card ${i > 0 ? "-ml-4" : ""}`}
        />
      ))}
      {extra > 0 && (
        <div className="-ml-4 flex h-11 w-11 items-center justify-center rounded-lg border bg-muted text-xs font-medium text-muted-foreground ring-2 ring-card">
          +{extra}
        </div>
      )}
    </div>
  );
}

function CopyOrderId({ id }: { id: string }) {
  const [done, setDone] = useState(false);

  return (
    <span
      role="button"
      tabIndex={0}
      aria-label="Copy order ID"
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard.writeText(id);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          navigator.clipboard.writeText(id);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }
      }}
      className="inline-flex cursor-pointer items-center text-muted-foreground transition-colors hover:text-foreground"
    >
      {done ? (
        <Check className="h-3.5 w-3.5" />
      ) : (
        <Copy className="h-3.5 w-3.5" />
      )}
    </span>
  );
}

function PriceRow({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between ${
        strong
          ? "text-sm font-semibold text-foreground"
          : "text-xs text-muted-foreground"
      }`}
    >
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function TrackOrderContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [contact1, setContact1] = useState(searchParams.get("phone") ?? "");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [copied, setCopied] = useState(false);

  const digitsOnly = contact1.replace(/\D/g, "");
  const isValid = digitsOnly.length === 10;

  async function runSearch(phone: string) {
    setLoading(true);
    setError(null);
    setSearched(true);
    setOrders(null);

    try {
      const params = new URLSearchParams({ contact1: phone });
      const res = await fetch(`/api/orders/track?${params.toString()}`);
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "We couldn't find any orders for that number.");
        return;
      }

      // Show paid orders only
      setOrders((data.orders as Order[]).filter(isPaid));
    } catch {
      setError("Something went wrong on our end. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  // Auto-run a search if the page was opened with ?phone=... in the URL
  useEffect(() => {
    const initial = searchParams.get("phone");
    if (initial && /^\d{10}$/.test(initial)) {
      runSearch(initial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!isValid) return;
    router.replace(`${pathname}?phone=${digitsOnly}`, { scroll: false });
    runSearch(digitsOnly);
  }

  function handleCopyLink() {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-2xl px-5 py-14 md:py-20">
        <div className="space-y-2 mb-8">
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-foreground">
            Where's my order?
          </h1>
          <p className="text-muted-foreground text-[15px] leading-relaxed max-w-md">
            Enter the phone number you used at checkout. We'll pull up every
            order tied to it.
          </p>
        </div>

        <div>
          <label
            htmlFor="contact1"
            className="block text-sm text-muted-foreground mb-2"
          >
            Phone number
          </label>

          <form
            onSubmit={handleSearch}
            className="flex flex-col sm:flex-row rounded-xl border border-input bg-card shadow-sm overflow-hidden transition-shadow focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background"
          >
            <Input
              id="contact1"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              maxLength={10}
              value={contact1}
              onChange={(e) => setContact1(e.target.value)}
              placeholder="98765 43210"
              aria-invalid={contact1.length > 0 && !isValid}
              className="h-16 flex-1 border-0 rounded-none shadow-none text-2xl font-semibold tracking-tight tabular-nums px-5 focus-visible:ring-0"
            />
            <Button
              type="submit"
              disabled={!isValid || loading}
              className="h-16 sm:w-40 w-full text-lg font-semibold tracking-tight rounded-none border-t sm:border-t-0 sm:border-l border-primary-foreground/10"
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Search className="h-5 w-5" />
              )}
              {loading ? "Searching" : "Track"}
            </Button>
          </form>

          {contact1.length > 0 && !isValid && (
            <p className="text-xs text-muted-foreground mt-2">
              Enter a valid 10-digit phone number.
            </p>
          )}
        </div>

        {loading && (
          <div className="mt-8 space-y-3" aria-busy="true">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="flex items-center gap-4 rounded-lg border bg-card p-5"
              >
                <Skeleton className="h-11 w-11 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-28" />
                </div>
                <Skeleton className="h-6 w-20 rounded-full" />
              </div>
            ))}
          </div>
        )}

        {!loading && error && (
          <Alert variant="destructive" className="mt-8">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {!loading && !error && searched && orders?.length === 0 && (
          <div className="mt-10 text-center py-10 border border-dashed rounded-lg">
            <Package className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">
              No orders found for this number.
            </p>
          </div>
        )}

        {!loading && !error && orders && orders.length > 0 && (
          <>
            <div className="flex items-center justify-between mt-10 mb-3">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                {orders.length === 1
                  ? "1 order found"
                  : `${orders.length} orders found`}
              </p>
              <button
                onClick={handleCopyLink}
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <LinkIcon className="h-3.5 w-3.5" />
                )}
                {copied ? "Link copied" : "Copy link to this result"}
              </button>
            </div>

            <Accordion
              type="single"
              collapsible
              defaultValue={orders[0].orderId}
              className="space-y-3"
            >
              {orders.map((order) => {
                const cancelled =
                  order.fulfillmentStatus?.toLowerCase() === "cancelled";
                const delivered =
                  order.fulfillmentStatus?.toLowerCase() === "delivered";
                const idx = stepIndex(order.fulfillmentStatus);
                const pairCount = order.items.length;

                return (
                  <AccordionItem
                    key={order.orderId}
                    value={order.orderId}
                    className="border rounded-lg overflow-hidden bg-card"
                  >
                    <Card className="border-0 shadow-none py-0 gap-0">
                      <AccordionTrigger className="px-5 py-4 hover:no-underline [&>svg]:shrink-0">
                        <div className="flex items-center gap-4 w-full pr-2">
                          <ThumbStack items={order.items} />

                          <div className="text-left flex-1 min-w-0">
                            <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                              <span className="truncate">
                                Order {order.orderId}
                              </span>
                              <CopyOrderId id={order.orderId} />
                            </p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {formatDate(order.createdAt)} ·{" "}
                              {pairCount === 1 ? "1 pair" : `${pairCount} pairs`}{" "}
                              · {formatPrice(order.totalAmount)}
                            </p>
                          </div>

                          {/* Stamped status seal — leans into the shipping-label motif */}
                          <Badge
                            variant={statusBadgeVariant(
                              order.fulfillmentStatus,
                            )}
                            className={`${
                              delivered || cancelled ? "-rotate-3 border-2" : ""
                            } capitalize shrink-0`}
                          >
                            {order.fulfillmentStatus}
                          </Badge>
                        </div>
                      </AccordionTrigger>

                      <AccordionContent className="px-5 pb-5">
                        <CardContent className="p-0">
                          <Perforation />

                          {cancelled ? (
                            <div className="flex items-center gap-2 text-destructive text-sm mb-1">
                              <XCircle className="h-4 w-4" />
                              This order was cancelled
                            </div>
                          ) : (
                            <div className="mb-1">
                              <div className="flex items-center">
                                {STEPS.map((step, i) => {
                                  const Icon = step.icon;
                                  const done = i <= idx;
                                  const current = i === idx;
                                  return (
                                    <div
                                      key={step.key}
                                      className="flex-1 flex items-center last:flex-none"
                                    >
                                      <div className="flex flex-col items-center gap-1.5">
                                        <div
                                          className={`h-8 w-8 rounded-full flex items-center justify-center border transition-colors ${
                                            done
                                              ? "bg-primary text-primary-foreground border-primary"
                                              : "bg-muted text-muted-foreground border-border"
                                          } ${current ? "ring-2 ring-primary/30 ring-offset-2 ring-offset-card" : ""}`}
                                        >
                                          <Icon className="h-4 w-4" />
                                        </div>
                                        <span
                                          className={`text-[10px] text-center ${
                                            done
                                              ? "text-foreground font-medium"
                                              : "text-muted-foreground"
                                          }`}
                                        >
                                          {step.label}
                                        </span>
                                      </div>
                                      {i < STEPS.length - 1 && (
                                        <div
                                          className={`h-0.5 flex-1 mx-1 mb-4 rounded-full ${
                                            i < idx ? "bg-primary" : "bg-border"
                                          }`}
                                        />
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {order.expectedDeliveryLabel && !cancelled && !delivered && (
                            <p className="text-xs text-muted-foreground mt-4">
                              Expected delivery:{" "}
                              <span className="text-foreground font-medium">
                                {order.expectedDeliveryLabel}
                              </span>
                            </p>
                          )}

                          <Perforation />

                          {/* Items with product images */}
                          <div className="space-y-4">
                            {order.items.map((item, i) => {
                              const path = productPath(item);
                              const thumb = <ProductThumb item={item} size={72} />;

                              return (
                                <div key={i} className="flex items-center gap-4">
                                  {path ? (
                                    <a
                                      href={path}
                                      aria-label={`View ${item.productName}`}
                                      className="shrink-0 rounded-lg transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                      {thumb}
                                    </a>
                                  ) : (
                                    thumb
                                  )}

                                  <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium text-foreground leading-snug line-clamp-2">
                                      {path ? (
                                        <a href={path} className="hover:underline">
                                          {item.productName}
                                        </a>
                                      ) : (
                                        item.productName
                                      )}
                                    </p>
                                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                      {item.size && (
                                        <Badge
                                          variant="outline"
                                          className="text-[10px] font-normal"
                                        >
                                          Size {item.size}
                                        </Badge>
                                      )}
                                      {item.isFreeItem && (
                                        <Badge
                                          variant="secondary"
                                          className="text-[10px]"
                                        >
                                          Free
                                        </Badge>
                                      )}
                                    </div>
                                  </div>

                                  <p className="text-sm font-medium text-foreground shrink-0 tabular-nums">
                                    {item.isFreeItem
                                      ? "₹0"
                                      : formatPrice(item.price)}
                                  </p>
                                </div>
                              );
                            })}
                          </div>

                          {(order.shoeCleanerAddon || order.freeSocksOffer) && (
                            <div className="mt-4 flex flex-wrap gap-2">
                              {order.shoeCleanerAddon && (
                                <Badge variant="secondary" className="gap-1">
                                  <Sparkles className="h-3 w-3" />
                                  Shoe cleaner included
                                </Badge>
                              )}
                              {order.freeSocksOffer && (
                                <Badge variant="secondary" className="gap-1">
                                  <Gift className="h-3 w-3" />
                                  Free socks included
                                </Badge>
                              )}
                            </div>
                          )}

                          <Perforation />

                          {/* Price breakdown */}
                          <div className="space-y-2">
                            <PriceRow
                              label="Subtotal"
                              value={formatPrice(order.subtotal)}
                            />
                            <PriceRow
                              label="Shipping"
                              value={
                                order.shippingCharge > 0
                                  ? formatPrice(order.shippingCharge)
                                  : "Free"
                              }
                            />
                            <PriceRow
                              label="Total paid"
                              value={formatPrice(order.totalAmount)}
                              strong
                            />
                          </div>

                          <Perforation />

                          <div className="space-y-2 text-xs text-muted-foreground">
                            {order.customerName && (
                              <div className="flex items-center gap-2">
                                <User className="h-3.5 w-3.5 shrink-0" />
                                <p className="text-foreground font-medium">
                                  {order.customerName}
                                </p>
                              </div>
                            )}
                            <div className="flex items-start gap-2">
                              <MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                              <p>
                                {order.address},{" "}
                                {order.landmark ? `${order.landmark}, ` : ""}
                                {order.district}, {order.state} –{" "}
                                {order.pincode}
                              </p>
                            </div>
                          </div>

                          <Perforation />

                          <Button asChild variant="outline" className="w-full">
                            <a
                              href={buildWhatsAppLink(order)}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <MessageCircle className="h-4 w-4" />
                              Need help? Chat on WhatsApp
                            </a>
                          </Button>
                        </CardContent>
                      </AccordionContent>
                    </Card>
                  </AccordionItem>
                );
              })}
            </Accordion>
          </>
        )}
      </div>
    </main>
  );
}

export default function TrackOrderPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-background">
          <div className="mx-auto max-w-2xl px-5 py-14 md:py-20">
            <Skeleton className="h-9 w-64 mb-3" />
            <Skeleton className="h-5 w-80" />
          </div>
        </main>
      }
    >
      <TrackOrderContent />
    </Suspense>
  );
}