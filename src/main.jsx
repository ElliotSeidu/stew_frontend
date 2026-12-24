import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "@fontsource-variable/plus-jakarta-sans";
import "./index.css";
import App from "./App";
import { Providers } from "./context/Providers";
import { registerSW } from "virtual:pwa-register";

// The service worker updates silently; our own guarded listener below decides when a reload is safe.
registerSW({ immediate: true, onNeedReload() {}, onNeedRefresh() {}, onOfflineReady() {} });

createRoot(document.getElementById("root")).render(
    <StrictMode>
        <BrowserRouter>
            <Providers>
                <App />
            </Providers>
        </BrowserRouter>
    </StrictMode>
);

// When a NEW build's service worker takes over an already-controlled page, reload once so the page runs
// the new build. A first visit (no controller yet) is a first install, not an update: never reload then.
// Also never yank the page away mid-signup, verification or payment; the new worker applies on next navigation.
if ("serviceWorker" in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    const busyPath = () => /^\/app\/(signup|verify|checkout)(\/|$)|^\/app\/orders\/[^/]+(\/|$)/.test(window.location.pathname);
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (reloading || !hadController || busyPath()) return;
        reloading = true;
        window.location.reload();
    });
}
