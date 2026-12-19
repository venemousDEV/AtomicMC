'use client';

// Vendored from React Bits (https://reactbits.dev/r/ProfileCard-TS-TW).
// Local changes for AtomicMC:
// - rebuilt as a compact horizontal account card: pixel-art player head tile
//   on the left, name / kind / details on the right, optional Lucide action
//   button. Flat token surfaces (`--card`, `--foreground`, `--border`,
//   `--muted`); no foil, glare, grain, gradient scrim, blur, shadows, tilt or
//   parallax springs, no letter spacing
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
  name = '',
  title = '',
  handle = '',
  status = '',
  statusColor = 'var(--primary)',
  contactText = '',
  showUserInfo = true,
  onContactClick,
  backdropColor,
  radius = 12,
  className = ''
}: ProfileCardProps) => {
  const hasDetails = showUserInfo && (title || handle || status);

  return (
    <div
      className={`flex w-full min-w-0 items-center gap-3 rounded-[var(--pc-radius)] border border-border bg-card p-3 ${className}`.trim()}
      style={{ '--pc-radius': `${Math.max(0, radius)}px` } as CSSProperties}
    >
      {avatarUrl ? (
        <span
          className="flex size-12 flex-none items-center justify-center overflow-hidden rounded-lg border border-border bg-muted"
          style={backdropColor ? { background: backdropColor } : undefined}
        >
          <img
            src={avatarUrl}
            alt={name}
            className="block size-full object-contain [image-rendering:pixelated]"
            draggable={false}
          />
        </span>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {name && <h3 className="m-0 truncate text-body font-medium text-foreground">{name}</h3>}
        {hasDetails && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            {title && <span className="truncate text-meta text-muted-foreground">{title}</span>}
            {status && (
              <span
                className="flex items-center gap-1.5 whitespace-nowrap text-meta text-muted-foreground before:size-1.5 before:flex-none before:rounded-full before:bg-[var(--pc-status)] before:content-['']"
                style={{ '--pc-status': statusColor } as CSSProperties}
              >
                {status}
              </span>
            )}
          </div>
        )}
        {showUserInfo && handle && (
          <span className="truncate font-mono text-meta text-muted-foreground">{handle}</span>
        )}
      </div>

      {contactText && (
        <button
          type="button"
          className="flex h-10 flex-none cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-meta font-medium text-foreground transition-colors duration-150 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          onClick={onContactClick}
          aria-label={name ? `${contactText} ${name}` : contactText}
        >
          <Copy strokeWidth={1.75} className="size-4" aria-hidden />
          {contactText}
        </button>
      )}
    </div>
  );
};

export default memo(ProfileCard);
