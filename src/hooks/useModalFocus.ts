"use client";

import { useEffect, type RefObject } from "react";

/** Keep keyboard focus inside an open modal and restore its opener on close. */
export function useModalFocus(
  open: boolean,
  container: RefObject<HTMLElement | null>,
  initial: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    const dialog = container.current;
    if (!open || !dialog) return;
    const opener = document.activeElement as HTMLElement | null;
    const siblings = new Map<HTMLElement, boolean>();
    for (
      let node: HTMLElement | null = dialog;
      node?.parentElement;
      node = node.parentElement
    ) {
      for (const sibling of node.parentElement.children) {
        if (sibling !== node && sibling instanceof HTMLElement) {
          siblings.set(sibling, sibling.inert);
          sibling.setAttribute("inert", "");
        }
      }
    }
    const focusable = () =>
      [
        ...dialog.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])',
        ),
      ].filter(
        (node) => node.getClientRects().length > 0 && !node.closest("[inert]"),
      );
    const focusFirst = () =>
      (initial.current ?? focusable()[0] ?? dialog).focus();
    focusFirst();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const nodes = focusable();
      const first = nodes[0] ?? dialog;
      const last = nodes.at(-1) ?? dialog;
      if (
        !dialog.contains(document.activeElement) ||
        (event.shiftKey
          ? document.activeElement === first
          : document.activeElement === last)
      ) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    const onFocus = (event: FocusEvent) => {
      if (!dialog.contains(event.target as Node)) focusFirst();
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", onFocus);
      for (const [node, inert] of siblings) {
        if (inert) node.setAttribute("inert", "");
        else node.removeAttribute("inert");
      }
      if (opener?.isConnected) opener.focus();
    };
  }, [open, container, initial]);
}
