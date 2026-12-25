"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@repo/ui/button";
import { Modal } from "@repo/ui/sheet";
import { useT } from "@/lib/i18n/client";

/** Chrome and Edge hand this over when the site can be installed. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let promptEvent: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Set NEXT_PUBLIC_APP_INSTALL=0 to switch the service worker off and remove it from devices. */
const ENABLED = process.env.NEXT_PUBLIC_APP_INSTALL !== "0";

/**
 * Registers the offline page's service worker and keeps the browser's install
 * prompt for the footer link. It never opens a prompt by itself: the buyer
 * asks for the app, the site does not push it.
 */
export function AppInstall() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (!ENABLED) {
      void navigator.serviceWorker.getRegistrations().then((all) => all.forEach((one) => void one.unregister()));
      return;
    }
    // A development server rebuilds pages constantly; a worker would get in the way.
    if (process.env.NODE_ENV === "production") {
      void navigator.serviceWorker.register("/buyer/sw.js", { scope: "/buyer/" }).catch(() => undefined);
    }
    const keep = (event: Event) => {
      event.preventDefault();
      promptEvent = event as InstallPromptEvent;
      notify();
    };
    const installed = () => {
      promptEvent = null;
      notify();
    };
    window.addEventListener("beforeinstallprompt", keep);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", keep);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  return null;
}

/** The footer's "Install the app". Opens the browser's own prompt where there is one, and says how where there is not. */
export function InstallLink({ className }: { className?: string }) {
  const t = useT();
  const prompt = useSyncExternalStore(subscribe, () => promptEvent, () => null);
  const [open, setOpen] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [apple, setApple] = useState(false);

  useEffect(() => {
    setStandalone(window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);
    setApple(/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
  }, []);

  if (!ENABLED) return null;

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    await prompt.userChoice.catch(() => undefined);
    promptEvent = null;
    notify();
    setOpen(false);
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className} data-install-app>
        {t("install.button")}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("install.title")}>
        {standalone ? (
          <p>{t("install.installed")}</p>
        ) : (
          <>
            <p>{t("install.text")}</p>
            <p className="mt-2 text-sm text-graphite-600">{t("install.needsOnline")}</p>
            {prompt ? (
              <Button className="mt-4" onClick={install}>{t("install.now")}</Button>
            ) : (
              <p className="mt-4 font-medium text-graphite-950">{apple ? t("install.ios") : t("install.other")}</p>
            )}
          </>
        )}
      </Modal>
    </>
  );
}
