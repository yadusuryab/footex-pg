"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  AlertTriangle,
  Check,
  Info,
  Loader2,
  Lock,
  MessageCircle,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { CustomerDetailsForm } from "@/components/checkout/checkout-form";
import { site } from "@/lib/site-config";
import { client } from "@/sanityClient";
import { fbEvent } from "@/lib/fbq";

import { OrderSummary } from "@/components/checkout/order-summary";
import {
  BASE_PRICE,
  ONE_PAIR_PRICE,
  SHOE_CLEANER_PRICE,
  ONLINE_DELIVERY_MIN_DAYS,
  ONLINE_DELIVERY_MAX_DAYS,
  COD_DELIVERY_MIN_DAYS,
  COD_DELIVERY_MAX_DAYS,
} from "@/lib/checkout-constants";
import { getShippingBreakdown } from "@/lib/checkout-shipping";
import { getCodAdvance } from "@/lib/checkout-pricing";
import { DEFAULT_STATE } from "@/lib/indian-states";
import { StepProgress } from "@/components/checkout/step-progress";
import { CartItem } from "@/lib/types/checkout";
import { CheckoutStep, CustomerDetails } from "@/lib/types/checkout";
import { getExpectedDelivery } from "@/lib/checkout-utils";
import { EmptyCart } from "@/components/checkout/empty-cart";
import {
  PaymentStep,
  type CustomAddon,
} from "@/components/checkout/payment-step";

const SITE_ORIGIN = "https://footex.in";

const RAZORPAY_SRC = "https://checkout.razorpay.com/v1/checkout.js";

// One codebase, two deployments:
//   footex.in        -> NEXT_PUBLIC_CHECKOUT_MODE unset (Razorpay gateway)
//   offer.footex.in  -> NEXT_PUBLIC_CHECKOUT_MODE=whatsapp (WhatsApp order)
// NEXT_PUBLIC_ vars are inlined at build time, so each deployment needs
// its own env value (and its own build).
const IS_WHATSAPP = process.env.NEXT_PUBLIC_CHECKOUT_MODE === "whatsapp";

const REQUIRED_FIELDS = [
  "name",
  "contact1",
  "address",
  "district",
  "state",
  "pincode",
] as const;

declare global {
  interface Window {
    Razorpay: any;
  }
}

const loadRazorpay = (): Promise<boolean> =>
  new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if (window.Razorpay) return resolve(true);

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SRC}"]`,
    );
    if (existing) existing.remove(); // drop stale/failed tag before retrying

    const timeout = setTimeout(() => resolve(false), 8000);
    const s = document.createElement("script");
    s.src = RAZORPAY_SRC;
    s.async = true;
    s.onload = () => {
      clearTimeout(timeout);
      resolve(!!window.Razorpay);
    };
    s.onerror = () => {
      clearTimeout(timeout);
      resolve(false);
    };
    document.body.appendChild(s);
  });

export default function CheckoutPage() {
  const router = useRouter();
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [shippingMethod, setShippingMethod] = useState<"online" | "cod">(
    "online",
  );
  const [addShoeCleaner, setAddShoeCleaner] = useState(false);
  const [currentStep, setCurrentStep] = useState<CheckoutStep>("payment");
  const [customerDetails, setCustomerDetails] = useState<CustomerDetails>({
    name: "",
    contact1: "",
    contact2: "",
    address: "",
    district: "",
    state: DEFAULT_STATE,
    pincode: "",
    landmark: "",
    instagramId: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [orderDate] = useState<Date>(() => new Date());
  const [showPayAlert, setShowPayAlert] = useState(false);

  // Terms & Conditions must be ticked before an order can be placed
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [termsError, setTermsError] = useState(false);
  const termsRef = useRef<HTMLInputElement>(null);

  const [freeSocksOffer, setFreeSocksOffer] = useState(false);
  const [shoeCleanerAddon, setShoeCleanerAddon] = useState(false);
  const [customAddons, setCustomAddons] = useState<CustomAddon[]>([]);
  const [selectedAddonKeys, setSelectedAddonKeys] = useState<string[]>([]);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  // Preload Razorpay so it's usually ready before the click (gateway mode only)
  useEffect(() => {
    if (IS_WHATSAPP) return;
    loadRazorpay();
  }, []);

  useEffect(() => {
    try {
      const cart = JSON.parse(localStorage.getItem("cart") || "[]");
      setCartItems(Array.isArray(cart) ? cart : []);
    } catch {
      setCartItems([]);
    }
  }, []);

  useEffect(() => {
    client
      .fetch(
        `*[_type == "settings"][0]{
          freeSocksOffer,
          shoeCleanerAddon,
          "customAddons": customAddons[isActive != false]{
            _key,
            title,
            description,
            price,
            "imageUrl": image.asset->url + "?w=200&h=200&auto=format&q=80&fit=crop"
          }
        }`,
      )
      .then((data) => {
        setFreeSocksOffer(!!data?.freeSocksOffer);
        setShoeCleanerAddon(!!data?.shoeCleanerAddon);
        setCustomAddons(Array.isArray(data?.customAddons) ? data.customAddons : []);
      })
      .catch(() => {
        setFreeSocksOffer(false);
        setShoeCleanerAddon(false);
        setCustomAddons([]);
      })
      .finally(() => setSettingsLoaded(true));
  }, []);

  useEffect(() => {
    if (settingsLoaded && !shoeCleanerAddon && addShoeCleaner) {
      setAddShoeCleaner(false);
    }
  }, [settingsLoaded, shoeCleanerAddon, addShoeCleaner]);

  // Drop selected add-ons that were disabled or removed in Sanity
  useEffect(() => {
    if (!settingsLoaded) return;
    setSelectedAddonKeys((prev) => {
      const valid = prev.filter((k) => customAddons.some((a) => a._key === k));
      return valid.length === prev.length ? prev : valid;
    });
  }, [settingsLoaded, customAddons]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [currentStep]);

  // Warn before closing/refreshing the tab while a payment is in progress
  // (gateway only: the WhatsApp handoff is a quick redirect)
  useEffect(() => {
    if (IS_WHATSAPP || !isLoading) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isLoading]);

  const toggleCustomAddon = (key: string) => {
    setSelectedAddonKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const mainProduct = cartItems[0];

  // Offer type set by useAddToCart. Missing/unknown = two pair (original behavior).
  const offerType: "one-pair" | "two-pair" =
    mainProduct?.offerType === "one-pair" ? "one-pair" : "two-pair";
  const isOnePair = offerType === "one-pair";

  // Free flame socks only exist in the two pair offer
  const showFreeSocks = freeSocksOffer && !isOnePair;

  // Free pair only exists in the two pair offer
  const freeProduct = isOnePair ? undefined : mainProduct?.freeProduct;

  // Base price depends on the offer
  const offerBasePrice = isOnePair ? ONE_PAIR_PRICE : BASE_PRICE;

  // One pair: flat price for any shoe, never an extra.
  // Two pair: extra only when a pair costs more than the standard price.
  const pair1Extra = isOnePair
    ? 0
    : Math.max(0, (mainProduct?.price || BASE_PRICE) - BASE_PRICE);
  const pair2Extra = isOnePair
    ? 0
    : Math.max(0, (freeProduct?.price || BASE_PRICE) - BASE_PRICE);
  const subtotal = offerBasePrice + pair1Extra + pair2Extra;

  // Shipping depends on offer, payment method and selected state (Kerala vs outside)
  const shipping = getShippingBreakdown({
    offerType,
    shippingMethod,
    state: customerDetails.state,
  });
  const shippingCharge = shipping.total;

  const prepaidSavings = Math.max(
    0,
    getShippingBreakdown({
      offerType,
      shippingMethod: "cod",
      state: customerDetails.state,
    }).total -
      getShippingBreakdown({
        offerType,
        shippingMethod: "online",
        state: customerDetails.state,
      }).total,
  );

  const cleanerCharge =
    shoeCleanerAddon && addShoeCleaner ? SHOE_CLEANER_PRICE : 0;

  const selectedCustomAddons = customAddons.filter((a) =>
    selectedAddonKeys.includes(a._key),
  );
  const customAddonsCharge = selectedCustomAddons.reduce(
    (sum, a) => sum + (Number(a.price) || 0),
    0,
  );

  const totalAmount =
    subtotal + shippingCharge + cleanerCharge + customAddonsCharge;

  // COD advance (gateway only): one pair = COD shipping (₹150 Kerala / ₹200
  // outside), two pair = flat ₹300. Same helper the server uses.
  // WhatsApp mode has no online payment, so there is no advance.
  const isCod = shippingMethod === "cod";
  const gatewayCodAdvance = getCodAdvance(offerType, customerDetails.state);
  const codAdvance = IS_WHATSAPP ? 0 : gatewayCodAdvance;
  const remainingAmount = isCod && !IS_WHATSAPP ? totalAmount - codAdvance : 0;

  const onlineDelivery = getExpectedDelivery(
    ONLINE_DELIVERY_MIN_DAYS,
    ONLINE_DELIVERY_MAX_DAYS,
    orderDate,
  );
  const codDelivery = getExpectedDelivery(
    COD_DELIVERY_MIN_DAYS,
    COD_DELIVERY_MAX_DAYS,
    orderDate,
  );
  const activeDelivery =
    shippingMethod === "online" ? onlineDelivery : codDelivery;

  const phoneValid = /^\d{10}$/.test(customerDetails.contact1.trim());
  const pincodeValid = /^\d{6}$/.test(customerDetails.pincode.trim());

  const missingFields = REQUIRED_FIELDS.filter(
    (field) => !customerDetails[field]?.trim(),
  );

  const isFormValid = missingFields.length === 0 && phoneValid && pincodeValid;

  const getFieldError = (field: string): string | undefined => {
    if (!touched[field]) return undefined;
    if (
      (REQUIRED_FIELDS as readonly string[]).includes(field) &&
      !customerDetails[field as keyof CustomerDetails]?.trim()
    ) {
      return "This field is required";
    }
    if (
      field === "contact1" &&
      customerDetails.contact1.trim() &&
      !phoneValid
    ) {
      return "Enter a valid 10-digit phone number";
    }
    if (
      field === "pincode" &&
      customerDetails.pincode.trim() &&
      !pincodeValid
    ) {
      return "Enter a valid 6-digit pincode";
    }
    return undefined;
  };

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    setCustomerDetails((prev) => ({ ...prev, [name]: value }));
  };

  const handleStateChange = (state: string) => {
    setCustomerDetails((prev) => ({ ...prev, state }));
    setTouched((prev) => ({ ...prev, state: true }));
  };

  const handleInputBlur = (
    e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name } = e.target;
    setTouched((prev) => ({ ...prev, [name]: true }));
  };

  // Free pair is only included in the two pair offer
  const hasFreePair =
    !isOnePair && !!mainProduct?.buyOneGetOne && !!freeProduct;

  // Shared shape for Meta Pixel content params, built from cart contents.
  const buildPixelPayload = () => {
    const ids = [mainProduct?._id].filter(Boolean) as string[];
    if (hasFreePair && freeProduct?._id) ids.push(freeProduct._id);
    return {
      content_ids: ids,
      content_type: "product" as const,
      contents: ids.map((id) => ({ id, quantity: 1 })),
      num_items: ids.length,
      currency: "INR",
    };
  };

  // The ONLY place Purchase is fired. Call it only after the server has
  // verified the payment and returned an order ID.
  const trackPurchase = (value: number, paymentId: string) => {
    try {
      fbEvent(
        "Purchase",
        { ...buildPixelPayload(), value },
        paymentId, // event ID, lets Meta de-duplicate
      );
    } catch (err) {
      // A tracking error must never make a paid order look failed
      console.error("Purchase tracking failed:", err);
    }
  };

  // reason  -> gateway failure fallback (order not confirmed, manual check)
  // orderId -> WhatsApp-mode order already saved in Sanity
  const buildWhatsAppMessage = (opts: { reason?: string; orderId?: string }) => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : SITE_ORIGIN;

    const pairBlock = (n: number, p: any) => {
      const extra = Math.max(0, (p?.price || BASE_PRICE) - BASE_PRICE);
      return `*PAIR ${n}*\nProduct: ${p?.productName?.toUpperCase() || "Unknown"}\nSize: ${p?.selectedSize || "N/A"}\nExtra: ₹${extra}\nLink: ${origin}/p/${p?._id}`;
    };

    const pairs = [pairBlock(1, mainProduct)];
    if (hasFreePair && freeProduct) pairs.push(pairBlock(2, freeProduct));

    const title = isOnePair ? "1 PAIR SHOES ORDER" : "2 PAIR SHOES ORDER";

    const headerLine = opts.reason
      ? `⚠️ ${opts.reason}. Please confirm this order manually.\n\n`
      : opts.orderId
        ? `Order ID: ${opts.orderId}\n\n`
        : "";

    const shippingLine =
      shippingCharge === 0
        ? "FREE (Online Payment)"
        : `₹${shippingCharge} (${isCod ? "Cash on Delivery" : "Prepaid"})`;

    const customAddonLines = selectedCustomAddons
      .map((a) => `Add-on: ${a.title} (+₹${a.price})\n`)
      .join("");

    const advanceLine =
      isCod && !IS_WHATSAPP ? `Advance attempted: ₹${gatewayCodAdvance}\n` : "";

    return `*${title}*\n\n${headerLine}${pairs.join("\n\n")}

*CUSTOMER DETAILS*
Name: ${customerDetails.name}
Instagram: ${customerDetails.instagramId || "N/A"}
Address: ${customerDetails.address}
District: ${customerDetails.district}
State: ${customerDetails.state}
Pincode: ${customerDetails.pincode}
Landmark: ${customerDetails.landmark || "N/A"}
Contact No.1: ${customerDetails.contact1}
Contact No.2: ${customerDetails.contact2 || "N/A"}

*ORDER SUMMARY*
Base Price: ₹${subtotal}
${showFreeSocks ? "Offer: Free Flame Socks\n" : ""}${cleanerCharge > 0 ? `Add-on: Shoe Cleaner (+₹${SHOE_CLEANER_PRICE})\n` : ""}${customAddonLines}Shipping: ${shippingLine}
${advanceLine}${activeDelivery?.label ? `Expected Delivery: ${activeDelivery.label}\n` : ""}*GRAND TOTAL: ₹${totalAmount}*`.trim();
  };

  // No Purchase event here: the order is not confirmed.
  const redirectToWhatsAppFallback = (reason: string) => {
    const message = buildWhatsAppMessage({ reason });
    window.open(
      `https://wa.me/${site.phone}?text=${encodeURIComponent(message)}`,
      "_blank",
    );
    localStorage.removeItem("cart");
    setFormErrors([
      `${reason}. We've opened WhatsApp so you can confirm your order directly with us.`,
    ]);
    setIsLoading(false);
  };

  const goToDetailsStep = () => {
    setCurrentStep("details");
  };

  // Server pricing needs only identifiers + options; it re-reads all prices.
  const buildLines = () => {
    const lines = [
      {
        productId: mainProduct._id,
        selectedSize: mainProduct.selectedSize,
        isFreeItem: false,
      },
    ];
    if (hasFreePair && freeProduct) {
      lines.push({
        productId: freeProduct._id,
        selectedSize: freeProduct.selectedSize,
        isFreeItem: true,
      });
    }
    return lines;
  };

  // Step 1: validate, check terms, then either place the WhatsApp order or
  // show the pay-alert popup (gateway)
  const handlePayClick = () => {
    setTouched((prev) => {
      const next = { ...prev };
      REQUIRED_FIELDS.forEach((field) => {
        next[field] = true;
      });
      return next;
    });

    if (!isFormValid) return;

    // Gentle nudge instead of blocking the button: highlight the checkbox
    if (!acceptedTerms) {
      setTermsError(true);
      termsRef.current?.focus();
      return;
    }

    if (IS_WHATSAPP) {
      handleWhatsAppOrder();
    } else {
      setShowPayAlert(true);
    }
  };

  // ---- WhatsApp flow: save order in Sanity, then open WhatsApp ----
  // No Purchase event: nothing has been paid yet.
  const handleWhatsAppOrder = async () => {
    setIsLoading(true);
    setFormErrors([]);

    try {
      const res = await fetch("/api/checkout/whatsapp-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerType,
          lines: buildLines(),
          customerDetails,
          shippingMethod,
          addShoeCleaner: shoeCleanerAddon && addShoeCleaner,
          customAddonKeys: selectedAddonKeys,
          freeSocksOffer: showFreeSocks,
          expectedDeliveryLabel: activeDelivery.label,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not create order");

      const message = buildWhatsAppMessage({ orderId: data.humanOrderId });
      localStorage.removeItem("cart");
      // Navigate (not window.open): after an await, popups get blocked on iOS
      window.location.href = `https://wa.me/${site.phone}?text=${encodeURIComponent(message)}`;
    } catch (e: any) {
      setIsLoading(false);
      setFormErrors([e?.message || "Failed to create order. Please try again."]);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  // ---- Gateway flow: runs after the user confirms the popup ----
  const handleRazorpayPayment = async () => {
    setIsLoading(true);
    setFormErrors([]);

    const loaded = await loadRazorpay();
    if (!loaded) {
      redirectToWhatsAppFallback("Payment gateway is currently unavailable");
      return;
    }

    try {
      const createRes = await fetch("/api/checkout/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerType, // server uses this to pick the base price
          lines: buildLines(),
          customerDetails, // server validates state for the outside-Kerala charge
          shippingMethod,
          addShoeCleaner: shoeCleanerAddon && addShoeCleaner,
          customAddonKeys: selectedAddonKeys, // server re-reads title/price from Sanity
          freeSocksOffer: showFreeSocks,
          expectedDeliveryLabel: activeDelivery.label,
        }),
      });
      const createData = await createRes.json();
      if (!createRes.ok) {
        throw new Error(createData?.error || "Could not create order");
      }

      const { razorpayOrder } = createData;

      const options = {
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        name: site.name || "Footex",
        description: isCod
          ? `COD Advance Payment (₹${codAdvance})`
          : isOnePair
            ? "1 Pair Shoes Order"
            : "2 Pair Shoes Order",
        order_id: razorpayOrder.id,
        prefill: {
          name: customerDetails.name,
          contact: customerDetails.contact1,
        },
        theme: { color: "#000000" },
        handler: async (response: any) => {
          try {
            const verifyRes = await fetch("/api/checkout/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(response), // only razorpay_* fields
            });
            const verifyData = await verifyRes.json();

            // Successful order = HTTP OK + verified + order ID returned
            if (
              !verifyRes.ok ||
              verifyData?.success !== true ||
              !verifyData?.orderId
            ) {
              redirectToWhatsAppFallback("Payment verification failed");
              return;
            }

            // Full order value (for COD, not just the advance paid now)
            trackPurchase(
              createData.totalAmount ?? totalAmount,
              response.razorpay_payment_id,
            );

            localStorage.removeItem("cart");
            router.push(
              `/order-confirmed?payment_id=${response.razorpay_payment_id}&order_id=${verifyData.orderId}`,
            );
          } catch {
            redirectToWhatsAppFallback("We couldn't confirm your payment");
          }
        },
        modal: { ondismiss: () => setIsLoading(false) },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", () =>
        redirectToWhatsAppFallback("Your payment failed"),
      );
      rzp.open();
    } catch (e: any) {
      redirectToWhatsAppFallback(e?.message || "We couldn't start the payment");
    }
  };

  if (!cartItems.length || !mainProduct) {
    return <EmptyCart isInvalid={cartItems.length > 0} />;
  }

  const ctaLabel = IS_WHATSAPP
    ? `Order via WhatsApp — ₹${totalAmount}`
    : isCod
      ? `Pay ₹${codAdvance} advance`
      : `Pay now — ₹${totalAmount}`;

  return (
    <main className="container mx-auto px-4 max-w-2xl min-h-screen pb-64">
      <div className="py-6">
        <StepProgress currentStep={currentStep} />

        {!IS_WHATSAPP && isLoading && (
          <Alert className="mb-4 rounded-xl border-amber-400 bg-amber-50 text-amber-900">
            <AlertTriangle className="h-4 w-4 !text-amber-600" />
            <AlertDescription className="font-medium">
              Payment in progress. Please don&apos;t close, refresh or go back
              until you reach the order confirmation page. If you switch UPI
              apps, return to this page after paying.
            </AlertDescription>
          </Alert>
        )}

        {formErrors.length > 0 && (
          <Alert variant="destructive" className="mb-4 rounded-xl">
            <AlertDescription>
              <ul className="list-disc list-inside space-y-1">
                {formErrors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        {currentStep === "payment" ? (
          <PaymentStep
            offerType={offerType}
            mainProduct={mainProduct}
            freeProduct={freeProduct}
            freeSocksOffer={showFreeSocks}
            shoeCleanerAddon={shoeCleanerAddon}
            addShoeCleaner={addShoeCleaner}
            setAddShoeCleaner={setAddShoeCleaner}
            customAddons={customAddons}
            selectedAddonKeys={selectedAddonKeys}
            toggleCustomAddon={toggleCustomAddon}
            shippingMethod={shippingMethod}
            setShippingMethod={setShippingMethod}
            onlineDeliveryLabel={onlineDelivery.label}
            codDeliveryLabel={codDelivery.label}
            codAdvance={codAdvance}
            isWhatsApp={IS_WHATSAPP}
            onContinue={goToDetailsStep}
          />
        ) : (
          <div>
            <h2 className="text-base font-semibold mb-1">Delivery details</h2>
            <p className="text-sm text-muted-foreground mb-5">
              Enter your details for order delivery
            </p>
            <CustomerDetailsForm
              customerDetails={customerDetails}
              handleInputChange={handleInputChange}
              handleInputBlur={handleInputBlur}
              handleStateChange={handleStateChange}
              getFieldError={getFieldError}
            />
          </div>
        )}

        <OrderSummary
          isOnePair={isOnePair}
          pair1Extra={pair1Extra}
          pair2Extra={pair2Extra}
          freeSocksOffer={showFreeSocks}
          shoeCleanerAddon={shoeCleanerAddon}
          addShoeCleaner={addShoeCleaner}
          selectedCustomAddons={selectedCustomAddons}
          shippingMethod={shippingMethod}
          shippingCharge={shippingCharge}
          outsideKeralaExtra={shipping.outsideExtra}
          prepaidSavings={prepaidSavings}
          activeDeliveryEnd={activeDelivery.end}
          totalAmount={totalAmount}
        />

        {isCod && !IS_WHATSAPP && (
          <p className="text-xs text-muted-foreground mt-3 text-center">
            ₹{codAdvance} advance now, ₹{remainingAmount} on delivery
          </p>
        )}
      </div>

      {currentStep === "details" && (
        <div className="fixed bottom-0 inset-x-0 z-40 border-t bg-background/90 backdrop-blur-xl shadow-[0_-10px_30px_-12px_rgba(0,0,0,0.15)]">
          <div className="container mx-auto max-w-2xl px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {/* Terms & Conditions */}
            <label
              htmlFor="accept-terms"
              className={`group flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-[13px] leading-snug transition-all duration-200 ${
                termsError && !acceptedTerms
                  ? "border-amber-300 bg-amber-50 ring-4 ring-amber-100"
                  : acceptedTerms
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-border bg-muted/40 hover:bg-muted/70"
              }`}
            >
              <input
                id="accept-terms"
                ref={termsRef}
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => {
                  setAcceptedTerms(e.target.checked);
                  if (e.target.checked) setTermsError(false);
                }}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-all duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-black/60 ${
                  acceptedTerms
                    ? "border-black bg-black text-white scale-105"
                    : termsError
                      ? "border-amber-400 bg-white"
                      : "border-neutral-300 bg-white group-hover:border-neutral-400"
                }`}
              >
                <Check
                  className={`h-3.5 w-3.5 transition-all duration-200 ${
                    acceptedTerms ? "scale-100 opacity-100" : "scale-50 opacity-0"
                  }`}
                  strokeWidth={3}
                />
              </span>
              <span className="text-foreground/80">
                I agree to the{" "}
                <a
                  href="/T&C"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="font-semibold text-foreground underline decoration-foreground/30 underline-offset-2 transition-colors hover:decoration-foreground"
                >
                  Terms &amp; Conditions
                </a>
              </span>
            </label>

            {termsError && !acceptedTerms && (
              <p className="mt-1.5 flex items-center gap-1.5 px-1 text-xs font-medium text-amber-700">
                <Info className="h-3.5 w-3.5 shrink-0" />
                Almost there! Tick the box above to place your order.
              </p>
            )}

            {/* Primary action */}
            <Button
              onClick={handlePayClick}
              disabled={isLoading}
              className={`mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-semibold tracking-tight  transition-all duration-200 active:scale-[0.98] ${
                IS_WHATSAPP
                  ? "bg-[#25D366] text-white shadow-[#25D366]/30 hover:bg-[#1ebe5b]"
                  : "shadow-black/20"
              }`}
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {IS_WHATSAPP ? "Preparing order..." : "Processing..."}
                </>
              ) : (
                <>
                  {IS_WHATSAPP ? (
                    <MessageCircle className="h-4 w-4" />
                  ) : (
                    <Lock className="h-4 w-4" />
                  )}
                  {ctaLabel}
                </>
              )}
            </Button>

            {!isFormValid && (
              <p className="mt-2 flex items-center justify-center gap-1.5 text-xs font-medium text-rose-600">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                Fill all required fields to continue
              </p>
            )}

            {/* Reassurance */}
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                {IS_WHATSAPP ? (
                  <MessageCircle className="h-3 w-3" />
                ) : (
                  <ShieldCheck className="h-3 w-3" />
                )}
                {IS_WHATSAPP
                  ? "Confirm on WhatsApp"
                  : "Secure payment via Razorpay"}
              </span>
              <span className="h-1 w-1 rounded-full bg-border" />
              <span className="inline-flex items-center gap-1">
                <Truck className="h-3 w-3" />
                Delivery {activeDelivery.label}
              </span>
            </div>

            {!IS_WHATSAPP && (
              <p className="mt-2 flex items-start justify-center gap-1.5 rounded-lg bg-amber-50/70 px-3 py-1.5 text-center text-[11px] leading-snug text-amber-800">
                <Info className="mt-px h-3 w-3 shrink-0" />
                <span>
                  After paying, stay on this page until you see the order
                  confirmation.
                </span>
              </p>
            )}
          </div>
        </div>
      )}

      {!IS_WHATSAPP && (
        <AlertDialog open={showPayAlert} onOpenChange={setShowPayAlert}>
          <AlertDialogContent className="max-w-sm rounded-2xl">
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
                Important before you pay
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2 text-sm text-left">
                  <p>
                    Do <strong>not</strong> close, refresh or go back until you
                    see the <strong>order confirmation page</strong>.
                  </p>
                  <ul className="list-disc list-inside space-y-1">
                    <li>
                      Switching UPI apps is fine, but return to this page after
                      paying.
                    </li>
                    <li>
                      Your order is confirmed only after the confirmation page
                      appears.
                    </li>
                    <li>
                      If money is deducted and you don&apos;t see it, WhatsApp
                      us with your payment screenshot.
                    </li>
                  </ul>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="gap-2 sm:gap-2">
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setShowPayAlert(false);
                  handleRazorpayPayment();
                }}
              >
                I understand, continue
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </main>
  );
}