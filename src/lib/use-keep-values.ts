"use client";

import { startTransition, type FormEvent } from "react";

/**
 * React 19 resets uncontrolled fields after every form action, including
 * failed ones, so a validation error would wipe what the user typed.
 * Submitting through onSubmit keeps the values; forms reset themselves
 * explicitly on success where that is wanted.
 */
export function keepValuesOnSubmit(dispatch: (form: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const data = new FormData(e.currentTarget, submitter);
    startTransition(() => dispatch(data));
  };
}
