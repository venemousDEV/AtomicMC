'use client';

// Vendored from React Bits (https://reactbits.dev/r/ProfileCard-TS-TW).
// Local changes for AtomicMC:
// - flat token surfaces (`--card`, `--foreground`, `--border`, `--muted`);
//   no foil, glare, grain, gradient scrim, blur, shadows, tilt or parallax
//   springs (the pointer-tracking engine is removed), no letter spacing
// - the picture is a pixel-art player head shown whole on the card surface
//   instead of a full-bleed photo; the name and title sit on a flat caption
//   strip and the contact button uses a Lucide icon with a 150ms colour change
// - honours the in-app Reduce animations switch (nothing moves either way)

import { memo, type CSSProperties } from 'react';
import { Copy } from 'lucide-react';

export interface ProfileCardProps {
  avatarUrl?: string;
  miniAvatarUrl?: string;
  name?: string;
  title?: string;
  handle?: string;
  status?: string;
  statusColor?: string;
  contactText?: string;
  showUserInfo?: boolean;
  onContactClick?: () => void;
  backdropColor?: string;
  radius?: number;
  className?: string;
}

const ProfileCard = ({
  avatarUrl = '',
  miniAvatarUrl,
  name = '',
  title = '',
  handle = '',
  status = '',
  statusColor = 'var(--primary)',
  contactText = '',
  showUserInfo = true,
  onContactClick,
  backdropColor,
  radius = 16,
  className = ''
}: ProfileCardProps) => {
  return (
    <div
      className={`relative w-[340px] max-w-full ${className}`.trim()}
      style={{ '--pc-radius': `${Math.max(0, radius)}px` } as CSSProperties}
    >
      <div className="relative flex flex-col gap-2 rounded-[calc(var(--pc-radius)+10px)] border border-border bg-card p-2.5">
        <div
          className="relative isolate flex aspect-[4/5] w-full items-center justify-center overflow-hidden rounded-[var(--pc-radius)] border border-border bg-muted"
          style={backdropColor ? { background: backdropColor } : undefined}
        >
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={name}
              className="h-[62%] w-auto max-w-[70%] object-contain [image-rendering:pixelated]"
              draggable={false}
            />
          ) : null}
          {(name || title) && (
            <div className="absolute inset-x-0 bottom-0 flex flex-col gap-0.5 border-t border-border bg-card px-4 py-2.5">
              {name && <h3 className="m-0 truncate text-body font-medium text-foreground">{name}</h3>}
              {title && <p className="m-0 truncate text-meta text-muted-foreground">{title}</p>}
            </div>
          )}
        </div>

        {showUserInfo && (
          <div className="flex min-w-0 items-center gap-3 px-2 pb-1.5 pt-0.5">
            {miniAvatarUrl && (
              <span className="relative size-9 flex-none overflow-hidden rounded-full border border-border bg-muted">
                <img
                  className="block h-full w-full object-contain [image-rendering:pixelated]"
                  src={miniAvatarUrl}
                  alt=""
                  draggable={false}
                />
              </span>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              {handle && <span className="truncate text-meta font-medium text-foreground">{handle}</span>}
              {status && (
                <span
                  className="flex items-center gap-1.5 whitespace-nowrap text-meta text-muted-foreground before:size-1.5 before:flex-none before:rounded-full before:bg-[var(--pc-status)] before:content-['']"
                  style={{ '--pc-status': statusColor } as CSSProperties}
                >
                  {status}
                </span>
              )}
            </div>
            {contactText && (
              <button
                type="button"
                className="flex h-9 flex-none cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-meta font-medium text-foreground transition-colors duration-150 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                onClick={onContactClick}
                aria-label={name ? `${contactText} ${name}` : contactText}
              >
                <Copy strokeWidth={1.75} className="size-4" aria-hidden />
                {contactText}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default memo(ProfileCard);
