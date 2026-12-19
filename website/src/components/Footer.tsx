import { download, nav, site } from "../data/content";
import { Logo } from "./Logo";

export function Footer() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto w-full max-w-site px-4 py-12 sm:px-6">
        <div className="flex flex-col gap-10 md:flex-row md:items-start md:justify-between">
          <div className="max-w-xs">
            <Logo />
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              {site.headline} A local-first Minecraft: Java Edition launcher for
              Windows.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-10 sm:gap-16">
            <div>
              <h2 className="text-meta font-medium text-muted-foreground">
                Explore
              </h2>
              <ul className="mt-3 flex list-none flex-col gap-2 p-0">
                {nav.map((item) => (
                  <li key={item.href} className="list-none">
                    <a
                      href={item.href}
                      className="text-sm text-foreground no-underline transition-colors duration-150 hover:text-primary"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h2 className="text-meta font-medium text-muted-foreground">
                Get AtomicMC
              </h2>
              <ul className="mt-3 flex list-none flex-col gap-2 p-0">
                <li className="list-none">
                  <a
                    href={download.href}
                    download={download.fileName}
                    className="text-sm text-foreground no-underline transition-colors duration-150 hover:text-primary"
                  >
                    {download.label}
                  </a>
                </li>
                <li className="list-none text-meta text-muted-foreground">
                  {download.os}
                </li>
                <li className="list-none text-meta text-muted-foreground">
                  Version {download.version} · {download.size}
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-border pt-6 text-meta text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-2xl">{site.disclaimer}</p>
          <p className="flex-none">© 2026 AtomicMC</p>
        </div>
      </div>
    </footer>
  );
}
