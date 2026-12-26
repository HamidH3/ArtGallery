import type { Metadata } from "next";
import { Lozenge } from "@/components/site/Ornaments";
import { isStripeConfigured } from "@/lib/stripe";
import { ShopSmallPrint } from "../ShopSmallPrint";
import { BasketView } from "./BasketView";

export const metadata: Metadata = {
  title: "Your basket",
  robots: { index: false, follow: true },
};

export default function BasketPage() {
  return (
    <div className="px-5 pt-[calc(var(--nav-h)+4rem)] pb-28 sm:px-10 lg:px-16">
      <header className="mx-auto max-w-[40rem] text-center">
        <h1 className="font-display text-[2.8rem] leading-none font-light text-ivory sm:text-[3.4rem]">Your basket</h1>
        <Lozenge className="mx-auto mt-6 text-gold-light/75" />
      </header>
      <BasketView enabled={isStripeConfigured} />
      <ShopSmallPrint className="mt-24" />
    </div>
  );
}
