import { useEffect, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, m } from "motion/react";
import { Download, Menu, X } from "lucide-react";
import { download, nav, spyIds } from "../data/content";
import { useDocumentTheme, usePalette } from "../hooks/useDocumentTheme";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { useScrollSpy } from "../hooks/useScrollSpy";
import { useTheme } from "../hooks/useTheme";
import { EASE_IN, EASE_OUT } from "../lib/motion";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import GooeyNav from "./reactbits/GooeyNav";

const MOBILE_LINKS = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.04, delayChildren: 0.05 } },
};

const MOBILE_LINK = {
  hidden: { opacity: 0, y: -8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.25, ease: EASE_OUT },
  },
};

export function Header() {
  const { theme, toggleTheme } = useTheme();
  const active = useScrollSpy(spyIds);
  const reduceMotion = useReducedMotion();
  const documentTheme = useDocumentTheme();
  const palette = usePalette();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(
    () => window.matchMedia("(min-width: 1024px)").matches,
  );
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // Hairline + solid background only after the page has moved a little.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Escape closes the mobile menu and sends focus back to the menu button.
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (
        headerRef.current &&
        !headerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [menuOpen]);

  // The dropdown belongs to small screens; close it if the window grows.
  // The same query mounts the desktop navigation only on large screens.
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const onChange = (event: MediaQueryListEvent) => {
      setIsDesktop(event.matches);
      if (event.matches) setMenuOpen(false);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const bordered = scrolled || menuOpen;

  return (
    <header
      ref={headerRef}
      className={`sticky top-0 z-50 border-b bg-background transition-colors duration-150 ${
        bordered ? "border-border" : "border-transparent"
      }`}
    >
      <div className="mx-auto flex h-16 w-full max-w-site items-center justify-between gap-4 px-4 sm:px-6">
        <Logo />

        {/* Desktop navigation. It is only mounted on large screens so phones
            never run the GooeyNav canvas or its clip-path effect. */}
        {isDesktop ? (
          reduceMotion ? (
            <nav aria-label="Main">
              <ul className="flex items-center gap-1">
                {nav.map((item) => {
                  const isActive = active === item.spy;
                  return (
                    <li key={item.href}>
                      <a
                        href={item.href}
                        aria-current={isActive ? "location" : undefined}
                        className={`relative inline-flex h-10 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap no-underline transition-colors duration-150 ${
                          isActive
                            ? "text-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {item.label}
                        {isActive ? (
                          <m.span
                            layoutId="nav-indicator"
                            className="absolute inset-x-3 bottom-1 h-0.5 rounded-full bg-primary"
                            transition={{ duration: 0.2, ease: EASE_OUT }}
                          />
                        ) : null}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>
          ) : (
            <GooeyNav
              ariaLabel="Main"
              items={nav.map(({ label, href }) => ({ label, href }))}
              activeIndex={Math.max(
                0,
                nav.findIndex((item) => item.spy === active),
              )}
              theme={documentTheme}
              color={palette.primary}
              activeTextColor={palette.primaryForeground}
              size="md"
              frame={false}
              particleCount={10}
              spread={40}
              gooeyness={0.4}
              wobble={0.4}
              timeVariance={200}
              animationTime={500}
              hoverEffect
              style={
                {
                  "--gn-ink": "var(--foreground)",
                  "--gn-muted": "var(--muted-foreground)",
                } as CSSProperties
              }
            />
          )
        ) : null}

        <div className="flex items-center gap-1 sm:gap-2">
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
          <a
            href={download.href}
            download={download.fileName}
            className="btn btn-primary hidden sm:inline-flex"
          >
            <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            {download.label}
          </a>
          <button
            ref={menuButtonRef}
            type="button"
            className="btn-icon lg:hidden"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? "mobile-menu" : undefined}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? (
              <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile navigation panel */}
      <AnimatePresence>
        {menuOpen ? (
          <m.nav
            id="mobile-menu"
            aria-label="Mobile"
            className="absolute inset-x-0 top-full border-b border-border bg-card lg:hidden"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4, transition: { duration: 0.15, ease: EASE_IN } }}
            transition={{ duration: 0.25, ease: EASE_OUT }}
          >
            <m.ul
              className="mx-auto w-full max-w-site px-4 py-2 sm:px-6"
              variants={MOBILE_LINKS}
              initial="hidden"
              animate="visible"
            >
              {nav.map((item) => {
                const isActive = active === item.spy;
                return (
                  <m.li key={item.href} variants={MOBILE_LINK} className="list-none">
                    <a
                      href={item.href}
                      onClick={() => setMenuOpen(false)}
                      aria-current={isActive ? "location" : undefined}
                      className={`flex h-12 items-center gap-2 border-b border-border text-base font-medium no-underline transition-colors duration-150 ${
                        isActive ? "text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isActive ? "bg-primary" : "bg-transparent"
                        }`}
                        aria-hidden="true"
                      />
                      {item.label}
                    </a>
                  </m.li>
                );
              })}
              <m.li variants={MOBILE_LINK} className="list-none py-4">
                <a
                  href={download.href}
                  download={download.fileName}
                  onClick={() => setMenuOpen(false)}
                  className="btn btn-primary w-full"
                >
                  <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  {download.label}
                </a>
                <p className="mt-3 text-center text-meta text-muted-foreground">
                  {download.meta}
                </p>
              </m.li>
            </m.ul>
          </m.nav>
        ) : null}
      </AnimatePresence>
    </header>
  );
}
