import { Suspense } from "react";
import DashboardView from "@/components/Admin/DashboardView";
import MobileHome, { MobileHomeSkeleton } from "@/components/Admin/home/MobileHome";

// Render on each request to read fresh data from the DB; never prerender at
// build time (the build has no database connection).
export const dynamic = "force-dynamic";

// Phones: the bank-app style home. Tablets and desktop: the sales dashboard
// (on phones it is at /admin/dashboard).
export default function AdminHome() {
  return (
    <>
      <div className="md:hidden">
        <Suspense fallback={<MobileHomeSkeleton />}>
          <MobileHome />
        </Suspense>
      </div>
      <div className="hidden md:block">
        <Suspense>
          <DashboardView />
        </Suspense>
      </div>
    </>
  );
}
