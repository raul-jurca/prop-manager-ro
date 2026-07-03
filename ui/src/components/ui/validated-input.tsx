import * as React from "react";
import { Check, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export type Validator = (value: string) => string | null;

interface ValidatedInputProps extends Omit<React.ComponentProps<typeof Input>, "onBlur"> {
  label?: string;
  /** Return an error message string, or null when valid. */
  validate?: Validator;
  /** Called on blur with the latest error (or null). */
  onValidated?: (error: string | null) => void;
  hint?: string;
}

/**
 * Input with on-blur validation:
 * - green check + green border when valid
 * - red X + red border + error message when invalid
 * Validation does NOT trigger on keystroke — only on blur (and after first blur, on change).
 */
export const ValidatedInput = React.forwardRef<HTMLInputElement, ValidatedInputProps>(
  (
    { label, validate, onValidated, hint, className, id, value, onChange, ...props },
    ref,
  ) => {
    const internalId = React.useId();
    const inputId = id ?? internalId;
    const [touched, setTouched] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);

    const runValidation = (v: string) => {
      const next = validate ? validate(v) : null;
      setError(next);
      onValidated?.(next);
      return next;
    };

    const showState = touched && !!validate && typeof value === "string" && value.length > 0;
    const isValid = showState && error === null;
    const isInvalid = showState && error !== null;

    return (
      <div className="space-y-1.5">
        {label && (
          <Label htmlFor={inputId} className={cn(isInvalid && "text-destructive")}>
            {label}
          </Label>
        )}
        <div className="relative">
          <Input
            ref={ref}
            id={inputId}
            value={value}
            onChange={(e) => {
              onChange?.(e);
              if (touched) runValidation(e.target.value);
            }}
            onBlur={(e) => {
              setTouched(true);
              runValidation(e.target.value);
            }}
            aria-invalid={isInvalid || undefined}
            className={cn(
              "pr-9 transition-colors",
              isValid &&
                "border-green-500 focus-visible:ring-green-500 dark:border-green-500",
              isInvalid &&
                "border-destructive focus-visible:ring-destructive",
              className,
            )}
            {...props}
          />
          {isValid && (
            <Check className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-green-600 dark:text-green-400 animate-in fade-in zoom-in-50 duration-200" />
          )}
          {isInvalid && (
            <X className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-destructive animate-in fade-in zoom-in-50 duration-200" />
          )}
        </div>
        {isInvalid ? (
          <p className="text-xs text-destructive animate-in fade-in slide-in-from-top-1 duration-200">
            {error}
          </p>
        ) : hint ? (
          <p className="text-xs text-muted-foreground">{hint}</p>
        ) : null}
      </div>
    );
  },
);
ValidatedInput.displayName = "ValidatedInput";
