import { Suspense } from "react";
import { QuotaPageSkeleton } from "@/shared/components/Loading";
import ProviderLimits from "../usage/components/ProviderLimits";

export default function QuotaPage() {
  return (
    <Suspense fallback={<QuotaPageSkeleton />}>
      <ProviderLimits />
    </Suspense>
  );
}
