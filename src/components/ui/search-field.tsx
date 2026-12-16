// Shared search field: visible "Search" name, a divider and a muted hint
// placeholder inside a 40px control-border field, with a clear button.

import { useId } from "react";
import { Search, X } from "lucide-react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Example hint shown while the field is empty. */
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/** Search input with a visible label and a clear button. */
export function SearchField({
  value,
  onChange,
  placeholder = "Search",
  disabled = false,
  className,
}: SearchFieldProps) {
  const inputId = useId();

  return (
    <div
      className={cn(
        "search-field flex h-10 min-w-0 flex-1 items-center gap-2 rounded-md border border-input bg-card px-3",
        disabled && "opacity-50",
        className,
      )}
    >
      <Search
        className="size-4 shrink-0 text-muted-foreground"
        strokeWidth={1.75}
        aria-hidden
      />
      <label
        htmlFor={inputId}
        className="shrink-0 text-body font-medium text-foreground"
      >
        Search
      </label>
      <span aria-hidden className="h-4 w-px shrink-0 bg-border" />
      <input
        id={inputId}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        className="min-w-0 flex-1 bg-transparent text-body text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
      />
      {value !== "" && !disabled && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Clear search"
              onClick={() => onChange("")}
              className="-my-2 -mr-3 shrink-0"
            >
              <X strokeWidth={1.75} />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Clear search</TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}
