"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { Globe, Home, Lock } from "lucide-react";

const SIZE_CLASSES = {
  sm: "w-6 h-4 rounded-[3px] text-[9px]",
  md: "w-7 h-5 rounded-[4px] text-[10px]",
  lg: "w-10 h-7 rounded-[5px] text-xs",
};

const ICON_SIZES = {
  sm: "size-3",
  md: "size-3.5",
  lg: "size-4",
};

export default function CountryFlag({ countryCode = "", isLocal = false, size = "sm" }) {
  const [imgFailed, setImgFailed] = useState(false);
  const code = String(countryCode || "").trim().toUpperCase();
  const boxClass = SIZE_CLASSES[size] || SIZE_CLASSES.sm;
  const iconClass = ICON_SIZES[size] || ICON_SIZES.sm;

  if (code === "LO") {
    return (
      <span
        data-i18n-skip="true"
        className={`inline-flex items-center justify-center shrink-0 border border-blue-500/30 bg-blue-500/10 text-blue-500 ${boxClass}`}
        title="Localhost"
      >
        <Home className={iconClass} />
      </span>
    );
  }

  if (code === "LN" || code === "PN" || isLocal) {
    return (
      <span
        data-i18n-skip="true"
        className={`inline-flex items-center justify-center shrink-0 border border-indigo-500/30 bg-indigo-500/10 text-indigo-500 ${boxClass}`}
        title="Private Network"
      >
        <Lock className={iconClass} />
      </span>
    );
  }

  if (/^[A-Z]{2}$/.test(code) && !imgFailed) {
    return (
      <span
        data-i18n-skip="true"
        className={`inline-flex items-center justify-center shrink-0 overflow-hidden border border-border/60 bg-surface-2 ${boxClass}`}
        title={code}
      >
        <img
          src={`https://flagcdn.com/w40/${code.toLowerCase()}.png`}
          alt={code}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover block"
        />
      </span>
    );
  }

  if (/^[A-Z]{2}$/.test(code)) {
    return (
      <span
        data-i18n-skip="true"
        className={`inline-flex items-center justify-center shrink-0 border border-border/70 bg-surface-2 font-mono font-bold text-text-main ${boxClass}`}
      >
        {code}
      </span>
    );
  }

  return (
    <span
      data-i18n-skip="true"
      className={`inline-flex items-center justify-center shrink-0 border border-border/60 bg-surface-2 text-text-muted ${boxClass}`}
      title="Unknown"
    >
      <Globe className={iconClass} />
    </span>
  );
}

CountryFlag.propTypes = {
  countryCode: PropTypes.string,
  isLocal: PropTypes.bool,
  size: PropTypes.oneOf(["sm", "md", "lg"]),
};
