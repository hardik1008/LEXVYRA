"use client";

import { keepValuesOnSubmit } from "@/lib/use-keep-values";
import { createContext, useActionState, useContext, useEffect, useId, useRef, type ReactNode } from "react";
import { Button, type ButtonProps } from "./button";
import { cn } from "@/lib/cn";

export type FormState = { ok: true; message?: string; data?: unknown } | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> } | null;
type ServerAction = (state: FormState, form: FormData) => Promise<FormState>;

const ErrorsCtx = createContext<Record<string, string[] | undefined> | undefined>(undefined);
const PendingCtx = createContext(false);

export function ActionForm({
  action, children, className, resetOnSuccess = true, onSuccess,
}: {
  action: ServerAction;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) {
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  const fieldErrors = state && !state.ok ? state.fieldErrors : undefined;
  return (
    <ErrorsCtx.Provider value={fieldErrors}>
      <PendingCtx.Provider value={pending}>
        <form ref={ref} action={formAction} onSubmit={keepValuesOnSubmit(formAction)} className={cn("flex flex-col gap-4", className)}>
          {children}
          <div aria-live="polite" className="empty:hidden">
            {state && !state.ok && (
              <p role="alert" className="text-[13px] text-danger bg-danger-50 border border-danger/20 rounded-md px-3 py-2">{state.error}</p>
            )}
            {state?.ok && state.message && (
              <p className="text-[13px] text-forest bg-forest-50 border border-forest-100 rounded-md px-3 py-2">{state.message}</p>
            )}
          </div>
        </form>
      </PendingCtx.Provider>
    </ErrorsCtx.Provider>
  );
}

export function Submit({ children, ...rest }: ButtonProps) {
  const pending = useContext(PendingCtx);
  return (
    <Button type="submit" loading={pending} {...rest}>
      {children}
    </Button>
  );
}

/** Label + control with server-side field errors from the enclosing ActionForm. */
export function F({
  label, name, hint, required, className, children,
}: {
  label: string;
  name: string;
  hint?: ReactNode;
  required?: boolean;
  className?: string;
  children: (p: { id: string; name: string; required?: boolean; "aria-invalid"?: boolean; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  const errors = useContext(ErrorsCtx)?.[name];
  const err = errors?.[0];
  const describedBy = err ? `${id}-e` : hint ? `${id}-h` : undefined;
  return (
    <div className={cn("flex flex-col gap-1.5 min-w-0", className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-ink-2">
        {label}
        {!required && <span className="font-normal text-faint"> (optional)</span>}
      </label>
      {children({ id, name, required, "aria-invalid": err ? true : undefined, "aria-describedby": describedBy })}
      {err ? (
        <p id={`${id}-e`} className="text-xs text-danger">{err}</p>
      ) : hint ? (
        <p id={`${id}-h`} className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

/** One-click mutation with optional confirmation. Hidden fields carry ids; the server re-validates everything. */
export function ActionButton({
  action, fields, children, confirm, variant = "secondary", size = "sm", className,
}: {
  action: ServerAction;
  fields: Record<string, string>;
  children: ReactNode;
  confirm?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form
      action={formAction}
      className={cn("inline-flex flex-col items-start gap-1", className)}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <Button type="submit" variant={variant} size={size} loading={pending}>
        {children}
      </Button>
      {state && !state.ok && <span role="alert" className="text-xs text-danger max-w-xs">{state.error}</span>}
    </form>
  );
}
