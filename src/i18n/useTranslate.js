"use client";

import { useEffect, useState } from "react";
import { getCurrentLocale, onLocaleChange, translate } from "./runtime";

export function useTranslate() {
  const [locale, setLocale] = useState(getCurrentLocale);

  useEffect(() => {
    setLocale(getCurrentLocale());
    return onLocaleChange(() => {
      setLocale(getCurrentLocale());
    });
  }, []);

  return { t: translate, locale };
}
