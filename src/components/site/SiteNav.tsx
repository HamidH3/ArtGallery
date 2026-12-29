"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BasketButton } from "./BasketButton";

/**
 * Gallery · wordmark · About. Symmetrical, like the lettering over a museum entrance.
 * Over the dark entrance hall it is transparent; once the visitor walks in it settles onto parchment.
 */
export function SiteNav({ name }: { name: string }) {
  return <NavBar name={name} pathname={usePathname()} />;
}

/**
 * The same bar before the address is known. When a page is rebuilt after a painting is edited,
 * Next.js renders the shared layout without the address first; reading it there (outside a
 * Suspense boundary) made painting and print pages fail until the next deploy.
 */
export function SiteNavFallback({ name }: { name: string }) {
  return <NavBar name={name} pathname="" />;
}

function NavBar({ name, pathname }: { name: string; pathname: string }) {
  const onHome = pathname === "/";
  const onWork = pathname.startsWith("/works/");
  const [pastHero, setPastHero] = useState(false);

  useEffect(() => {
    if (!onHome) return;
    const update = () => setPastHero(window.scrollY > window.innerHeight * 0.72);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [onHome]);

  // The whole site is dark now; the bar only gains a backing once the visitor scrolls past the entrance.
  const tone = "dark";
  const showWordmark = !onHome || pastHero;
  const galleryCurrent = onHome || onWork;

  return (
    <header
      data-tone={tone}
      data-solid={(onHome && pastHero) || (!onHome && !onWork) || undefined}
      data-dark-solid=""
      className="site-nav fixed inset-x-0 top-0 z-50"
    >
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <nav aria-label="Main" className="mx-auto grid h-[var(--nav-h)] max-w-[90rem] grid-cols-[1fr_auto_1fr] items-center px-5 sm:px-10 lg:px-16">
        <div className="flex items-center gap-4 justify-self-start sm:gap-8">
          <Link href="/" className="nav-link" aria-current={galleryCurrent ? "page" : undefined}>
            Gallery
          </Link>
          <Link
            href="/purchase"
            className="nav-link"
            aria-current={pathname.startsWith("/purchase") && pathname !== "/purchase/basket" ? "page" : undefined}
          >
            Purchase
          </Link>
        </div>
        <Link
          href="/"
          className="wordmark px-3"
          data-visible={showWordmark || undefined}
          aria-label={`${name}, home`}
          tabIndex={showWordmark ? undefined : -1}
        >
          <Image src="/logo.png" alt="" width={880} height={1172} priority className="h-12 w-auto sm:h-14" />
        </Link>
        <div className="flex items-center gap-4 justify-self-end sm:gap-8">
          <Link href="/about" className="nav-link" aria-current={pathname === "/about" ? "page" : undefined}>
            About
          </Link>
          <BasketButton current={pathname === "/purchase/basket"} />
        </div>
      </nav>
    </header>
  );
}
