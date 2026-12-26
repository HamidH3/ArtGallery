"use client";

import { ShoppingBag } from "lucide-react";
import Link from "next/link";
import { basketCount, useBasket } from "@/lib/shop/basket";

/** The basket in the menu bar, with how many prints are in it. */
export function BasketButton({ current }: { current: boolean }) {
  const count = basketCount(useBasket());
  return (
    <Link
      href="/purchase/basket"
      className="basket-link nav-link"
      aria-current={current ? "page" : undefined}
      aria-label={count ? `Basket, ${count} ${count === 1 ? "print" : "prints"}` : "Basket, empty"}
    >
      <ShoppingBag size={19} strokeWidth={1.35} aria-hidden />
      {count ? (
        <span className="basket-count" aria-hidden>
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}
