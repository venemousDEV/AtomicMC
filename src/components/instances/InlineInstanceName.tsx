import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { cn } from "cn";

import { Input } from "@/components/ui/input";

interface InlineInstanceNameProps {
  /** The current instance name. */
  value: string;
  /** Whether this name is currently being edited. */
  editing: boolean;
  /** Starts inline editing, usually from the instance menu. */
  onStartRename: () => void;
  /** Leaves inline editing without saving. */
  onCancelRename: () => void;
  /** Saves the name and reports whether the backend accepted it. */
  onSave: (name: string) => Promise<boolean>;
  /** Extra classes for the name or input. */
  className?: string;
  /** Start editing with one click instead of the usual double-click. */
  editOnClick?: boolean;
  /** Render the display name as the page's main heading. */
  heading?: boolean;
}

/** Instance name that can be renamed in place without moving the layout. */
export function InlineInstanceName({
  value,
  editing,
  onStartRename,
  onCancelRename,
  onSave,
  className,
  editOnClick = false,
  heading = false,
}: InlineInstanceNameProps) {
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Start every rename with the current name and focus the text for editing.
  useEffect(() => {
    if (!editing) return;
    setDraft(value);
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing, value]);

  /** Saves the edited name and keeps the editor open when saving fails. */
  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    try {
      const saved = await onSave(draft);
      if (saved) onCancelRename();
    } finally {
      setSaving(false);
    }
  }

  /** Escape cancels without sending the edited name to the backend. */
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    setDraft(value);
    onCancelRename();
  }

  if (editing) {
    return (
      <form
        onSubmit={(event) => void handleSubmit(event)}
        onClick={(event) => event.stopPropagation()}
        className="pointer-events-auto min-w-0 flex-1"
      >
        <Input
          ref={inputRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          disabled={saving}
          aria-label="Instance name"
          maxLength={100}
          className={cn("w-full text-body font-medium", className)}
        />
      </form>
    );
  }

  const nameContent = value;

  if (editOnClick) {
    const nameButton = (
      <button
        type="button"
        onClick={onStartRename}
        aria-label={`Rename ${value}`}
        className={cn(
          "block w-full min-w-0 truncate text-left font-medium text-foreground",
          heading ? "text-page-title leading-8" : "text-body leading-5",
          className,
        )}
      >
        {nameContent}
      </button>
    );

    if (heading) {
      return <h1 className="min-w-0 truncate font-medium">{nameButton}</h1>;
    }
    return nameButton;
  }

  return (
    <span
      className={cn(
        "block w-full min-w-0 truncate text-body font-medium leading-5 text-foreground",
        className,
      )}
    >
      {nameContent}
    </span>
  );
}
