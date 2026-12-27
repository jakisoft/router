"use client";

import { cn } from "@/shared/utils/cn";
import Button from "./Button";
import Select from "./Select";
import { useTranslate } from "@/i18n/useTranslate";

export default function Pagination({
  currentPage,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions,
  className,
}) {
  const { t } = useTranslate();
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startItem = totalItems > 0 ? (safePage - 1) * pageSize + 1 : 0;
  const endItem = Math.min(safePage * pageSize, totalItems);

  if (totalItems === 0) return null;
  if (totalPages <= 1 && !onPageSizeChange) return null;

  const baseSizes = Array.isArray(pageSizeOptions) && pageSizeOptions.length > 0
    ? pageSizeOptions
    : [10, 20, 50, 100];
  const mergedSizes = Array.from(new Set([...baseSizes, pageSize])).sort((a, b) => a - b);

  const getPageNumbers = () => {
    const pages = [];
    const showMax = 5;
    let start = Math.max(1, safePage - 2);
    let end = Math.min(totalPages, start + showMax - 1);
    if (end - start + 1 < showMax) {
      start = Math.max(1, end - showMax + 1);
    }
    for (let i = start; i <= end; i += 1) {
      pages.push(i);
    }
    return pages;
  };

  const pageNumbers = getPageNumbers();

  return (
    <div
      className={cn(
        "flex flex-col sm:flex-row items-center justify-between gap-3 py-3 px-1",
        className
      )}
    >
      <div className="text-xs text-text-muted">
        {t("Showing")} <span className="font-semibold text-text-main">{startItem}</span>–
        <span className="font-semibold text-text-main">{endItem}</span> {t("of")}{" "}
        <span className="font-semibold text-text-main">{totalItems}</span>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
        {onPageSizeChange && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-text-muted">{t("Per page")}:</span>
            <Select
              size="sm"
              searchable={false}
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              options={mergedSizes.map((size) => ({ value: size, label: String(size) }))}
              className="w-20"
            />
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onPageChange(safePage - 1)}
              disabled={safePage === 1}
              className="w-7 px-0"
              aria-label={t("Previous page")}
            >
              <span className="material-symbols-outlined text-[16px]">chevron_left</span>
            </Button>

            {pageNumbers[0] > 1 && (
              <>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => onPageChange(1)}
                  className="w-7 px-0 hidden sm:inline-flex"
                >
                  1
                </Button>
                {pageNumbers[0] > 2 && (
                  <span className="text-text-muted px-1 text-xs hidden sm:inline">…</span>
                )}
              </>
            )}

            {pageNumbers.map((page) => (
              <Button
                key={page}
                variant={safePage === page ? "primary" : "ghost"}
                size="xs"
                onClick={() => onPageChange(page)}
                className={cn(
                  "w-7 px-0",
                  safePage === page ? "inline-flex" : "hidden sm:inline-flex"
                )}
              >
                {page}
              </Button>
            ))}

            {pageNumbers[pageNumbers.length - 1] < totalPages && (
              <>
                {pageNumbers[pageNumbers.length - 1] < totalPages - 1 && (
                  <span className="text-text-muted px-1 text-xs hidden sm:inline">…</span>
                )}
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => onPageChange(totalPages)}
                  className="w-7 px-0 hidden sm:inline-flex"
                >
                  {totalPages}
                </Button>
              </>
            )}

            <Button
              variant="ghost"
              size="xs"
              onClick={() => onPageChange(safePage + 1)}
              disabled={safePage === totalPages}
              className="w-7 px-0"
              aria-label={t("Next page")}
            >
              <span className="material-symbols-outlined text-[16px]">chevron_right</span>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
