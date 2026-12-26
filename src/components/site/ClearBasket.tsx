"use client";

import { useEffect } from "react";
import { clearBasket } from "@/lib/shop/basket";

/** Empties the basket once an order is paid. */
export function ClearBasket() {
  useEffect(() => clearBasket(), []);
  return null;
}
