import * as React from "react";
import { Loader2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface LoadingButtonProps extends ButtonProps {
  /** ms to show spinner after click before invoking onClick result (default 1000). */
  loadingMs?: number;
  loadingText?: string;
}

/**
 * Drop-in replacement for <Button> that shows a spinner for `loadingMs`
 * after being clicked. Useful for mock form submits.
 *
 * If `onClick` returns a Promise, the spinner is held until it resolves
 * (capped at `loadingMs` minimum).
 */
export const LoadingButton = React.forwardRef<HTMLButtonElement, LoadingButtonProps>(
  ({ loadingMs = 1000, loadingText, onClick, children, disabled, ...props }, ref) => {
    const [loading, setLoading] = React.useState(false);

    const handleClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
      if (loading) return;
      setLoading(true);
      const minDelay = new Promise((r) => setTimeout(r, loadingMs));
      try {
        const maybe = onClick?.(e);
        if (maybe && typeof (maybe as Promise<unknown>).then === "function") {
          await Promise.all([minDelay, maybe]);
        } else {
          await minDelay;
        }
      } finally {
        setLoading(false);
      }
    };

    return (
      <Button
        ref={ref}
        onClick={handleClick}
        disabled={disabled || loading}
        {...props}
      >
        {loading && <Loader2 className={cn("animate-spin")} />}
        {loading && loadingText ? loadingText : children}
      </Button>
    );
  },
);
LoadingButton.displayName = "LoadingButton";
