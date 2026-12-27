"use client";

import { DEFAULT_LOCALE, LOCALE_COOKIE, normalizeLocale } from "./config";

const localeCache = new Map();
const inFlightLoads = new Map();
const reloadCallbacks = new Set();
const pendingNodes = new Set();

const SKIP_TAGS = new Set([
  "script",
  "style",
  "code",
  "pre",
  "colgroup",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "select",
  "datalist",
  "optgroup",
  "textarea",
  "svg",
]);

const TRANSLATABLE_ATTRS = ["placeholder", "title", "aria-label"];

let translationMap = {};
let currentLocale = DEFAULT_LOCALE;
let observer = null;
let rafScheduled = false;
let initialized = false;

function getLocaleFromCookie() {
  if (typeof document === "undefined") return DEFAULT_LOCALE;
  const cookie = document.cookie
    .split(";")
    .find((c) => c.trim().startsWith(`${LOCALE_COOKIE}=`));
  const value = cookie ? decodeURIComponent(cookie.split("=")[1]) : DEFAULT_LOCALE;
  return normalizeLocale(value);
}

async function loadTranslations(locale) {
  if (locale === "en") {
    translationMap = {};
    return translationMap;
  }

  if (localeCache.has(locale)) {
    translationMap = localeCache.get(locale);
    return translationMap;
  }

  if (inFlightLoads.has(locale)) {
    translationMap = await inFlightLoads.get(locale);
    return translationMap;
  }

  const promise = (async () => {
    try {
      const response = await fetch(`/i18n/literals/${locale}.json`, { cache: "force-cache" });
      if (!response.ok) return {};
      const data = await response.json();
      const clean = data && typeof data === "object" ? data : {};
      localeCache.set(locale, clean);
      return clean;
    } catch {
      return {};
    } finally {
      inFlightLoads.delete(locale);
    }
  })();

  inFlightLoads.set(locale, promise);
  translationMap = await promise;
  return translationMap;
}

function interpolate(text, params) {
  if (!params || typeof params !== "object") return text;
  return String(text).replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match
  );
}

export function translate(text, params) {
  if (!text || typeof text !== "string") return text;
  const trimmed = text.trim();
  if (!trimmed) return text;
  let resolved = text;
  if (currentLocale !== "en") {
    const mapped = translationMap[trimmed];
    if (mapped) {
      const lead = text.slice(0, text.indexOf(trimmed));
      const trail = text.slice(text.indexOf(trimmed) + trimmed.length);
      resolved = `${lead}${mapped}${trail}`;
    }
  }
  return params ? interpolate(resolved, params) : resolved;
}

export function getCurrentLocale() {
  return currentLocale;
}

export function onLocaleChange(callback) {
  reloadCallbacks.add(callback);
  return () => {
    reloadCallbacks.delete(callback);
  };
}

function isSkippedElement(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return true;
  if (el.closest && el.closest("[data-i18n-skip]")) return true;
  const tag = el.tagName ? el.tagName.toLowerCase() : "";
  if (SKIP_TAGS.has(tag)) return true;
  if (el.classList && el.classList.contains("material-symbols-outlined")) return true;
  return false;
}

function processTextNode(node) {
  if (!node || !node.isConnected) return;
  const current = node.nodeValue;
  if (!current || !current.trim()) return;

  const parent = node.parentElement;
  if (!parent || isSkippedElement(parent)) return;

  const isOurTranslation = node._translated != null && current === node._translated;
  const isSameAsOriginal = current === node._originalText;
  if (!isOurTranslation && !isSameAsOriginal) {
    node._originalText = current;
  }
  if (node._originalText == null) node._originalText = current;

  const translated = currentLocale === "en" ? node._originalText : translate(node._originalText);
  node._translated = translated;

  if (translated !== node.nodeValue) {
    node.nodeValue = translated;
  }
}

function processAttributes(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE || isSkippedElement(el)) return;
  for (const attr of TRANSLATABLE_ATTRS) {
    if (!el.hasAttribute(attr)) continue;
    const val = el.getAttribute(attr);
    if (!val || !val.trim()) continue;
    const origKey = `_i18n_orig_${attr}`;
    const transKey = `_i18n_trans_${attr}`;
    const isOurs = el[transKey] != null && val === el[transKey];
    const isOrig = val === el[origKey];
    if (!isOurs && !isOrig) {
      el[origKey] = val;
    }
    if (el[origKey] == null) el[origKey] = val;
    const nextVal = currentLocale === "en" ? el[origKey] : translate(el[origKey]);
    el[transKey] = nextVal;
    if (nextVal !== val) {
      el.setAttribute(attr, nextVal);
    }
  }
}

function processElement(root) {
  if (!root || !root.isConnected) return;

  if (root.nodeType === Node.TEXT_NODE) {
    processTextNode(root);
    return;
  }

  if (root.nodeType !== Node.ELEMENT_NODE) return;
  if (root.closest && root.closest("[data-i18n-skip]")) return;

  processAttributes(root);

  const elemWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, null, false);
  let elem;
  while ((elem = elemWalker.nextNode())) {
    if (elem.hasAttribute && elem.hasAttribute("data-i18n-skip")) continue;
    processAttributes(elem);
  }

  const textWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
  let textNode;
  while ((textNode = textWalker.nextNode())) {
    processTextNode(textNode);
  }
}

function flushPendingNodes() {
  rafScheduled = false;
  if (currentLocale === "en") {
    pendingNodes.clear();
    return;
  }
  const batch = Array.from(pendingNodes);
  pendingNodes.clear();
  for (const node of batch) {
    if (!node || !node.isConnected) continue;
    if (node.nodeType === Node.TEXT_NODE) {
      processTextNode(node);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      processElement(node);
    }
  }
}

function scheduleNode(node) {
  if (currentLocale === "en" || !node) return;
  pendingNodes.add(node);
  if (!rafScheduled) {
    rafScheduled = true;
    requestAnimationFrame(flushPendingNodes);
  }
}

function disconnectObserver() {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  pendingNodes.clear();
  rafScheduled = false;
}

function ensureObserver() {
  if (typeof window === "undefined" || !document.body) return;
  if (currentLocale === "en") {
    disconnectObserver();
    return;
  }
  if (observer) return;

  observer = new MutationObserver((mutations) => {
    if (currentLocale === "en") return;
    for (const mutation of mutations) {
      if (mutation.type === "characterData") {
        scheduleNode(mutation.target);
        continue;
      }
      for (const node of mutation.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.TEXT_NODE) {
          scheduleNode(node);
        }
      }
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

export async function initRuntimeI18n() {
  if (typeof window === "undefined") return;
  if (initialized) return;
  initialized = true;

  currentLocale = getLocaleFromCookie();
  await loadTranslations(currentLocale);

  if (currentLocale !== "en") {
    processElement(document.body);
    ensureObserver();
  }
}

export function applyTranslationsToDom() {
  if (typeof window === "undefined" || !document.body) return;
  if (currentLocale === "en") return;
  processElement(document.body);
}

export async function reloadTranslations() {
  if (typeof window === "undefined") return;
  const nextLocale = getLocaleFromCookie();
  const changed = nextLocale !== currentLocale;
  currentLocale = nextLocale;
  await loadTranslations(currentLocale);

  if (changed) {
    reloadCallbacks.forEach((callback) => callback());
  }

  if (currentLocale === "en") {
    disconnectObserver();
    if (changed && document.body) {
      processElement(document.body);
    }
    return;
  }

  if (document.body) {
    processElement(document.body);
  }
  ensureObserver();
}
