import { Card, CardContent } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import { ArrowRight, Truck, Check, Gift, Package } from "lucide-react";
import { ProductImage } from "./product-image";
import { CartItem } from "@/lib/types/checkout";
import {
  OfferType,
  getBaseShipping,
  getOutsideKeralaExtra,
} from "@/lib/checkout-shipping";
import { ShoeCleanerAddon } from "./shoe-cleaner";

export type CustomAddon = {
  _key: string;
  title: string;
  description?: string;
  price: number;
  imageUrl?: string;
};

export function PaymentStep({
  offerType,
  mainProduct,
  freeProduct,
  freeSocksOffer,
  shoeCleanerAddon,
  addShoeCleaner,
  setAddShoeCleaner,
  customAddons = [],
  selectedAddonKeys = [],
  toggleCustomAddon,
  shippingMethod,
  setShippingMethod,
  onlineDeliveryLabel,
  codDeliveryLabel,
  codAdvance,
  isWhatsApp = false,
  onContinue,
}: {
  offerType: OfferType;
  mainProduct: CartItem;
  freeProduct?: CartItem;
  freeSocksOffer: boolean;
  shoeCleanerAddon: boolean;
  addShoeCleaner: boolean;
  setAddShoeCleaner: (v: boolean) => void;
  customAddons?: CustomAddon[];
  selectedAddonKeys?: string[];
  toggleCustomAddon?: (key: string) => void;
  shippingMethod: "online" | "cod";
  setShippingMethod: (v: "online" | "cod") => void;
  onlineDeliveryLabel: string;
  codDeliveryLabel: string;
  codAdvance: number;
  /** WhatsApp checkout mode: no online advance, COD is paid fully on delivery */
  isWhatsApp?: boolean;
  onContinue: () => void;
}) {
  const onlineShipping = getBaseShipping(offerType, "online");
  const codShipping = getBaseShipping(offerType, "cod");
  const prepaidSavings = Math.max(0, codShipping - onlineShipping);
  const outsideKeralaExtra = getOutsideKeralaExtra(offerType, shippingMethod);

  return (
    <Card className="border-none shadow-none bg-transparent">
      <CardContent className="p-0 space-y-7">
        {/* Product Pairs */}
        <div>
          <div className="grid grid-cols-2 gap-3">
            <div className="group relative rounded-2xl bg-muted/40 p-3 transition-colors">
              <ProductImage
                product={mainProduct}
                alt={mainProduct.productName || "Main Product"}
                borderClass="border-transparent"
              />
              <div className="mt-2.5">
                <p className="text-sm font-medium leading-tight truncate text-foreground">
                  {mainProduct.productName || "Product"}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Size {mainProduct.selectedSize || "N/A"}
                </p>
              </div>
              <span className="absolute top-2 left-2 text-[10px] font-medium bg-background/90 backdrop-blur px-2 py-0.5 rounded-full text-foreground/70">
                Pair 1
              </span>
            </div>

            {freeProduct && (
              <div className="group relative rounded-2xl bg-muted/40 p-3 transition-colors">
                <ProductImage
                  product={freeProduct}
                  alt={freeProduct.productName || "Free Product"}
                  borderClass="border-transparent"
                />
                <div className="mt-2.5">
                  <p className="text-sm font-medium leading-tight truncate text-foreground">
                    {freeProduct.productName || "Free Product"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Size {freeProduct.selectedSize || "N/A"}
                  </p>
                </div>
                <span className="absolute top-2 left-2 text-[10px] font-medium bg-emerald-600 text-white px-2 py-0.5 rounded-full">
                  Free
                </span>
              </div>
            )}
          </div>

          {freeSocksOffer && (
            <div className="relative mt-3 flex items-center gap-3 rounded-2xl border-2 border-dashed border-amber-300 bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 px-3.5 py-3 overflow-hidden">
              <div className="absolute -right-3 -top-3 h-14 w-14 rounded-full bg-amber-200/40" />
              <div className="absolute -right-6 top-4 h-10 w-10 rounded-full bg-orange-200/40" />

              <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-sm">
                <Gift className="h-5 w-5 text-white" />
              </div>

              <div className="relative flex-1 min-w-0">
                <p className="text-sm font-semibold text-amber-900">
                  Free Flame Socks with this order
                </p>
                <p className="text-xs text-amber-700/80 mt-0.5">
                  a pair of Flame Socks will be added to your order for free. Enjoy the comfort and style!
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Payment Options */}
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-2.5">
            Payment method
          </p>
          <RadioGroup
            value={shippingMethod}
            onValueChange={(v: "online" | "cod") => setShippingMethod(v)}
            className="space-y-2"
          >
            <label
              htmlFor="online"
              className={`relative flex items-center gap-3 rounded-2xl border p-4 cursor-pointer transition-all ${
                shippingMethod === "online"
                  ? "border-foreground bg-foreground/[0.03]"
                  : "border-border hover:border-foreground/30"
              }`}
            >
              <div
                className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition-all ${
                  shippingMethod === "online"
                    ? "border-foreground bg-foreground"
                    : "border-muted-foreground/40"
                }`}
              >
                {shippingMethod === "online" && (
                  <Check className="h-3 w-3 text-background" strokeWidth={3} />
                )}
              </div>
              <RadioGroupItem value="online" id="online" className="sr-only" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">Prepaid</span>
                  {onlineShipping === 0 ? (
                    <span className="text-xs font-medium text-emerald-600">
                      Free shipping
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-muted-foreground">
                      +₹{onlineShipping}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 mt-0.5">
                  <Truck className="h-3 w-3 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">
                    Arrives {onlineDeliveryLabel}
                  </span>
                </div>
                {prepaidSavings > 0 && (
                  <p className="text-xs font-medium text-emerald-600 mt-0.5">
                    Save ₹{prepaidSavings} vs COD
                  </p>
                )}
              </div>
            </label>
            <label
              htmlFor="cod"
              className={`relative flex items-center gap-3 rounded-2xl border p-4 cursor-pointer transition-all ${
                shippingMethod === "cod"
                  ? "border-foreground bg-foreground/[0.03]"
                  : "border-border hover:border-foreground/30"
              }`}
            >
              <div
                className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition-all ${
                  shippingMethod === "cod"
                    ? "border-foreground bg-foreground"
                    : "border-muted-foreground/40"
                }`}
              >
                {shippingMethod === "cod" && (
                  <Check className="h-3 w-3 text-background" strokeWidth={3} />
                )}
              </div>
              <RadioGroupItem value="cod" id="cod" className="sr-only" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">Cash on delivery</span>
                  <span className="text-xs font-medium text-muted-foreground">
                    +₹{codShipping}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Arrives {codDeliveryLabel}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {isWhatsApp
                    ? "Pay when your order arrives"
                    : `₹${codAdvance} advance now, rest on delivery`}
                </p>
              </div>
            </label>
          </RadioGroup>

          {outsideKeralaExtra > 0 && (
            <p className="text-xs text-muted-foreground mt-2.5">
              Outside Kerala: +₹{outsideKeralaExtra} shipping, applied when you
              choose your state.
              {!isWhatsApp &&
              offerType === "one-pair" &&
              shippingMethod === "cod"
                ? ` COD advance also becomes ₹${codAdvance + outsideKeralaExtra}.`
                : ""}
            </p>
          )}
        </div>

        {shoeCleanerAddon && (
          <ShoeCleanerAddon
            addShoeCleaner={addShoeCleaner}
            setAddShoeCleaner={setAddShoeCleaner}
          />
        )}

        {/* Custom add-ons (managed in Sanity > Site Settings) */}
        {customAddons.length > 0 && toggleCustomAddon && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">
              Add-ons
            </p>
            {customAddons.map((addon) => {
              const selected = selectedAddonKeys.includes(addon._key);
              return (
                <button
                  key={addon._key}
                  type="button"
                  role="checkbox"
                  aria-checked={selected}
                  onClick={() => toggleCustomAddon(addon._key)}
                  className={`w-full text-left flex items-center gap-3 rounded-2xl border p-3 transition-all ${
                    selected
                      ? "border-foreground bg-foreground/[0.03]"
                      : "border-border hover:border-foreground/30"
                  }`}
                >
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-muted flex items-center justify-center">
                    {addon.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={addon.imageUrl}
                        alt={addon.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Package className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium truncate">
                        {addon.title}
                      </span>
                      <span className="text-xs font-medium text-muted-foreground shrink-0">
                        +₹{addon.price}
                      </span>
                    </div>
                    {addon.description && (
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                        {addon.description}
                      </p>
                    )}
                  </div>
                  <div
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-all ${
                      selected
                        ? "border-foreground bg-foreground"
                        : "border-muted-foreground/40"
                    }`}
                  >
                    {selected && (
                      <Check className="h-3 w-3 text-background" strokeWidth={3} />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <Button
          onClick={onContinue}
          className="w-full h-12 text-sm font-medium rounded-md flex items-center gap-2"
        >
          Continue <ArrowRight className="h-4 w-4" />
        </Button>
      </CardContent>
    </Card>
  );
}