"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import { getProviderIconSrc, markProviderIconMissing } from "@/shared/utils/providerIcon";

function resolveSrc(src, providerId, baseUrl) {
  if (baseUrl) return getProviderIconSrc(providerId, baseUrl);
  if (src) {
    const m = String(src).match(/^\/providers\/([^/]+)\.png$/i);
    if (m) return getProviderIconSrc(m[1]);
    return src;
  }
  if (providerId) return getProviderIconSrc(providerId);
  return null;
}

export default function ProviderIcon({
  src,
  providerId,
  baseUrl,
  fallbackSrc = null,
  alt,
  size = 32,
  className = "",
  fallbackText = "?",
  fallbackColor,
}) {
  const primarySrc = resolveSrc(src, providerId, baseUrl);
  const [stage, setStage] = useState(0);

  useEffect(() => {
    setStage(0);
  }, [primarySrc, fallbackSrc]);

  const activeSrc = stage === 0 ? primarySrc : stage === 1 ? fallbackSrc : null;

  if (!activeSrc) {
    return (
      <span
        className={`inline-flex items-center justify-center font-bold rounded-lg ${className}`.trim()}
        style={{
          width: size,
          height: size,
          color: fallbackColor,
          fontSize: Math.max(10, Math.floor(size * 0.38)),
        }}
      >
        {fallbackText}
      </span>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      width={size}
      height={size}
      className={className}
      loading="lazy"
      decoding="async"
      onError={() => {
        if (stage === 0) {
          const m = String(activeSrc).match(/^\/providers\/([^/]+)\.png$/i);
          if (m) markProviderIconMissing(m[1]);
          if (providerId && !baseUrl) markProviderIconMissing(providerId);
          if (fallbackSrc && fallbackSrc !== activeSrc) {
            setStage(1);
            return;
          }
        }
        setStage(2);
      }}
    />
  );
}

ProviderIcon.propTypes = {
  src: PropTypes.string,
  providerId: PropTypes.string,
  baseUrl: PropTypes.string,
  fallbackSrc: PropTypes.string,
  alt: PropTypes.string,
  size: PropTypes.number,
  className: PropTypes.string,
  fallbackText: PropTypes.string,
  fallbackColor: PropTypes.string,
};
