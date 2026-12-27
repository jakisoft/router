"use client";

import { create } from "zustand";

let dialogSeq = 0;

export const useDialogStore = create((set, get) => ({
  queue: [],

  open: (config) => new Promise((resolve) => {
    const id = ++dialogSeq;
    set((state) => ({
      queue: [...state.queue, { id, ...config, resolve }],
    }));
  }),

  closeCurrent: (result) => {
    const current = get().queue[0];
    if (!current) return;
    set((state) => ({ queue: state.queue.slice(1) }));
    current.resolve(result);
  },

  alert: (input) => {
    const opts = typeof input === "string" ? { message: input } : (input || {});
    return get().open({
      mode: "alert",
      title: opts.title || "Notice",
      message: opts.message || "",
      confirmText: opts.confirmText || "OK",
      variant: opts.variant || "primary",
    });
  },

  confirm: (input) => {
    const opts = typeof input === "string" ? { message: input } : (input || {});
    return get().open({
      mode: "confirm",
      title: opts.title || "Confirm",
      message: opts.message || "",
      confirmText: opts.confirmText || "Confirm",
      cancelText: opts.cancelText || "Cancel",
      variant: opts.variant || "danger",
    });
  },

  prompt: (input) => {
    const opts = typeof input === "string" ? { message: input } : (input || {});
    return get().open({
      mode: "prompt",
      title: opts.title || "Input",
      message: opts.message || "",
      placeholder: opts.placeholder || "",
      defaultValue: opts.defaultValue || "",
      confirmText: opts.confirmText || "Save",
      cancelText: opts.cancelText || "Cancel",
      variant: opts.variant || "primary",
    });
  },
}));

export const dialog = {
  alert: (input) => useDialogStore.getState().alert(input),
  confirm: (input) => useDialogStore.getState().confirm(input),
  prompt: (input) => useDialogStore.getState().prompt(input),
};
