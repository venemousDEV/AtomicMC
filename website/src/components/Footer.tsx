import { download, nav, site } from "../data/content";
import { Logo } from "./Logo";

const linkClass =
  "text-sm font-medium text-foreground no-underline transition-colors duration-150 hover:text-primary";

export function Footer() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto w-full max-w-site px-4 py-10 sm:px-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-sm">
            <Logo />
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              A 3.7 MB, local-first Minecraft: Java Edition launcher for
              Windows.
            </p>
          </div>

          <nav aria-label="Footer">
            <ul className="flex list-none flex-wrap items-center gap-x-6 gap-y-2 p-0">
              {nav.map((item) => (
                <li key={item.href} className="list-none">
                  <a href={item.href} className={linkClass}>
                    {item.label}
                  </a>
                </li>
              ))}
              <li className="list-none">
                <a
                  href={download.href}
                  download={download.fileName}
                  className={linkClass}
                >
                  {download.label}
                </a>
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-border pt-5 text-meta text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-2xl">{site.disclaimer}</p>
          <p className="flex-none">© 2026 AtomicMC</p>
        </div>
      </div>
    </footer>
  );
}
