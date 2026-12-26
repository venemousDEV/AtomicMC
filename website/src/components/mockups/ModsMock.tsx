import { useState } from "react";
import { AnimatePresence, m } from "motion/react";
import { Check, LoaderCircle, Search, SlidersHorizontal } from "lucide-react";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import { EASE_OUT } from "../../lib/motion";
import { useMockTimers } from "./useMockTimers";

type MockItem = {
  slug: string;
  name: string;
  author: string;
  icon: string;
  installed: boolean;
};

type MockTab = {
  id: string;
  label: string;
  noun: string;
  items: MockItem[];
};

const TABS: MockTab[] = [
  {
    id: "mods",
    label: "Mods",
    noun: "mods",
    items: [
      {
        slug: "sodium",
        name: "Sodium",
        author: "CaffeineMC",
        icon: "/mods/sodium.webp",
        installed: false,
      },
      {
        slug: "iris",
        name: "Iris Shaders",
        author: "IrisShaders",
        icon: "/mods/iris.webp",
        installed: false,
      },
      {
        slug: "lithium",
        name: "Lithium",
        author: "CaffeineMC",
        icon: "/mods/lithium.webp",
        installed: true,
      },
      {
        slug: "ferrite-core",
        name: "FerriteCore",
        author: "malte0811",
        icon: "/mods/ferrite-core.webp",
        installed: true,
      },
      {
        slug: "fabric-api",
        name: "Fabric API",
        author: "FabricMC",
        icon: "/mods/fabric-api.png",
        installed: true,
      },
      {
        slug: "modmenu",
        name: "Mod Menu",
        author: "Prospector",
        icon: "/mods/modmenu.png",
        installed: false,
      },
    ],
  },
  {
    id: "resource-packs",
    label: "Resource packs",
    noun: "resource packs",
    items: [
      {
        slug: "fresh-animations",
        name: "Fresh Animations",
        author: "FreshLX",
        icon: "/mods/fresh-animations.webp",
        installed: true,
      },
      {
        slug: "better-leaves",
        name: "Motschen's Better Leaves",
        author: "Motschen",
        icon: "/mods/better-leaves.webp",
        installed: false,
      },
      {
        slug: "translations-for-sodium",
        name: "Translations for Sodium",
        author: "robotkoer",
        icon: "/mods/translations-for-sodium.webp",
        installed: false,
      },
    ],
  },
  {
    id: "shaders",
    label: "Shaders",
    noun: "shader packs",
    items: [
      {
        slug: "complementary-reimagined",
        name: "Complementary Shaders - Reimagined",
        author: "EminGT",
        icon: "/mods/complementary-reimagined.webp",
        installed: false,
      },
      {
        slug: "complementary-unbound",
        name: "Complementary Shaders - Unbound",
        author: "EminGT",
        icon: "/mods/complementary-unbound.webp",
        installed: false,
      },
      {
        slug: "bsl-shaders",
        name: "BSL Shaders",
        author: "CaptTatsu",
        icon: "/mods/bsl-shaders.webp",
        installed: true,
      },
    ],
  },
  {
    id: "datapacks",
    label: "Datapacks",
    noun: "datapacks",
    items: [
      {
        slug: "veinminer",
        name: "VeinMiner",
        author: "Miraculixx",
        icon: "/mods/veinminer.png",
        installed: false,
      },
      {
        slug: "terralith",
        name: "Terralith",
        author: "Starmute",
        icon: "/mods/terralith.webp",
        installed: false,
      },
      {
        slug: "dungeons-and-taverns",
        name: "Dungeons and Taverns",
        author: "NovaWostra",
        icon: "/mods/dungeons-and-taverns.webp",
        installed: true,
      },
    ],
  },
];

const INITIAL_INSTALLED: Record<string, boolean> = Object.fromEntries(
  TABS.flatMap((tab) => tab.items).map((item) => [item.slug, item.installed]),
);

const INITIAL_CHIPS: Record<string, boolean> = {
  Fabric: true,
  "1.21.4": true,
  Quilt: false,
};

const INSTALL_MS = 550;

/** Feature mockup: browsing and installing Modrinth content in an instance. */
export function ModsMock() {
  const reduceMotion = useReducedMotion();
  const { after } = useMockTimers();
  const [tabIndex, setTabIndex] = useState(0);
  const [query, setQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [chips, setChips] = useState(INITIAL_CHIPS);
  const [installed, setInstalled] = useState(INITIAL_INSTALLED);
  const [installing, setInstalling] = useState<string | null>(null);

  const tab = TABS[tabIndex];
  const needle = query.trim().toLowerCase();
  const results = tab.items.filter(
    (item) =>
      !needle ||
      item.name.toLowerCase().includes(needle) ||
      item.author.toLowerCase().includes(needle),
  );

  const selectTab = (index: number) => {
    setTabIndex(index);
    setQuery("");
  };

  const remove = (item: MockItem) => {
    if (installing === item.slug) return;
    setInstalled((current) => ({ ...current, [item.slug]: false }));
  };

  const install = (item: MockItem) => {
    if (installing) return;
    // With reduced motion there is no waiting state: mark it installed at once.
    if (reduceMotion) {
      setInstalled((current) => ({ ...current, [item.slug]: true }));
      return;
    }
    setInstalling(item.slug);
    after(() => {
      setInstalling(null);
      setInstalled((current) => ({ ...current, [item.slug]: true }));
    }, INSTALL_MS);
  };

  const swap = reduceMotion
    ? { duration: 0 }
    : { duration: 0.24, ease: EASE_OUT };

  return (
    <div
      role="group"
      aria-label="Interactive preview: browsing Modrinth content"
      className="flex min-h-0 flex-1 flex-col gap-2.5 bg-background p-3 sm:gap-3 sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-base font-medium">Browse content</p>
          <p className="truncate text-meta text-muted-foreground">
            Skyforge · Minecraft 1.21.4 · Fabric
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFiltersOpen((open) => !open)}
          aria-expanded={filtersOpen}
          aria-controls="mods-mock-filters"
          className={`inline-flex h-8 flex-none items-center gap-1.5 rounded-md border bg-card px-2.5 text-meta font-medium transition-colors duration-150 ${
            filtersOpen ? "border-primary text-foreground" : "border-input"
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
          Filters
        </button>
      </div>

      <AnimatePresence initial={false}>
        {filtersOpen ? (
          <m.div
            key="filters"
            id="mods-mock-filters"
            initial={reduceMotion ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { height: 0, opacity: 0 }}
            transition={swap}
            className="overflow-hidden"
          >
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-2">
              <span className="text-meta text-muted-foreground">Loaders</span>
              {["Fabric", "Quilt", "1.21.4"].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  aria-pressed={chips[chip]}
                  onClick={() =>
                    setChips((current) => ({
                      ...current,
                      [chip]: !current[chip],
                    }))
                  }
                  className={`rounded-md border px-2 py-0.5 text-meta transition-colors duration-150 ${
                    chips[chip]
                      ? "border-primary bg-muted font-medium text-foreground"
                      : "border-border text-muted-foreground"
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>
          </m.div>
        ) : null}
      </AnimatePresence>

      {/* Content type switch */}
      <div
        role="group"
        aria-label="Content type"
        className="flex flex-wrap gap-1.5"
      >
        {TABS.map((item, index) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={index === tabIndex}
            onClick={() => selectTab(index)}
            className={`rounded-md border px-2.5 py-1 text-meta transition-colors duration-150 ${
              index === tabIndex
                ? "border-control-border bg-muted font-medium text-foreground"
                : "border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={tab.id}
          initial={reduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={
            reduceMotion
              ? { opacity: 0, transition: { duration: 0 } }
              : { opacity: 0, y: -6 }
          }
          transition={swap}
          className="flex min-h-0 flex-1 flex-col gap-2.5 sm:gap-3"
        >
          {/* Search field with the active loader/version chips */}
          <label className="flex items-center gap-2 rounded-md border border-control-border bg-card px-3 py-2 text-meta transition-colors duration-150 focus-within:border-primary focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
            <Search
              className="h-3.5 w-3.5 flex-none text-muted-foreground"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`Search ${tab.label.toLowerCase()}`}
              aria-label={`Search ${tab.label.toLowerCase()}`}
              className="min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground"
            />
            {chips.Fabric ? (
              <span className="hidden rounded bg-muted px-1.5 py-0.5 text-meta text-muted-foreground sm:inline">
                Fabric
              </span>
            ) : null}
            {chips.Quilt ? (
              <span className="hidden rounded bg-muted px-1.5 py-0.5 text-meta text-muted-foreground sm:inline">
                Quilt
              </span>
            ) : null}
            {chips["1.21.4"] ? (
              <span className="hidden rounded bg-muted px-1.5 py-0.5 text-meta text-muted-foreground sm:inline">
                1.21.4
              </span>
            ) : null}
          </label>

          <div className="flex min-h-0 flex-1 flex-col">
            {results.length === 0 ? (
              <m.p
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-meta text-muted-foreground"
              >
                No {tab.noun} match &ldquo;{query.trim()}&rdquo;.
              </m.p>
            ) : (
              <ul className="mock-scroll flex min-h-0 flex-1 list-none flex-col gap-2 overflow-y-auto p-0 pr-1">
                <AnimatePresence initial={false}>
                  {results.map((item, index) => {
                    const isInstalled = installed[item.slug];
                    const isInstalling = installing === item.slug;
                    return (
                      <m.li
                        key={item.slug}
                        layout={!reduceMotion}
                        initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={
                          reduceMotion
                            ? { opacity: 0, transition: { duration: 0 } }
                            : { opacity: 0 }
                        }
                        transition={{
                          duration: reduceMotion ? 0 : 0.22,
                          delay: reduceMotion ? 0 : index * 0.035,
                          ease: EASE_OUT,
                        }}
                        className="flex flex-none items-center gap-3 rounded-lg border border-border bg-card p-2 transition-colors duration-150 hover:border-primary/50 sm:p-2.5"
                      >
                        <img
                          src={item.icon}
                          alt=""
                          width={36}
                          height={36}
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                          className="h-9 w-9 flex-none rounded-lg border border-border bg-muted object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-meta leading-5 font-medium">
                            {item.name}
                          </p>
                          <p className="truncate text-meta text-muted-foreground">
                            by {item.author}
                          </p>
                        </div>
                        <AnimatePresence mode="wait" initial={false}>
                          {isInstalling ? (
                            <m.span
                              key="installing"
                              initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: reduceMotion ? 0 : 0.14 }}
                              className="inline-flex h-7 flex-none items-center gap-1 rounded-md border border-border px-2 text-meta text-muted-foreground"
                            >
                              <LoaderCircle
                                className="spinner h-3 w-3"
                                aria-hidden="true"
                              />
                              Installing
                            </m.span>
                          ) : isInstalled ? (
                            <m.button
                              key="installed"
                              type="button"
                              initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: reduceMotion ? 0 : 0.14 }}
                              onClick={() => remove(item)}
                              aria-label={`Remove ${item.name}`}
                              title={`Remove ${item.name}`}
                              className="inline-flex h-7 flex-none items-center gap-1 rounded-md border border-border px-2 text-meta text-muted-foreground transition-colors duration-150 hover:text-foreground"
                            >
                              <Check
                                className="h-3 w-3"
                                strokeWidth={2}
                                aria-hidden="true"
                              />
                              Installed
                            </m.button>
                          ) : (
                            <m.button
                              key="install"
                              type="button"
                              initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: reduceMotion ? 0 : 0.14 }}
                              onClick={() => install(item)}
                              disabled={Boolean(installing)}
                              aria-label={`Install ${item.name}`}
                              className="inline-flex h-7 flex-none items-center rounded-md bg-primary px-2.5 text-meta font-medium text-primary-foreground transition-opacity duration-150 hover:opacity-90 disabled:opacity-60"
                            >
                              Install
                            </m.button>
                          )}
                        </AnimatePresence>
                      </m.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            )}
          </div>
        </m.div>
      </AnimatePresence>
    </div>
  );
}
