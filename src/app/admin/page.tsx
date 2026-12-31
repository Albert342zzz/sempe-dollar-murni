import { Suspense } from "react";
import { headers } from "next/headers";
import DashboardView from "@/components/Admin/DashboardView";
import PageSkeleton from "@/components/Admin/ui/PageSkeleton";
import { isPhone } from "@/lib/is-phone";
import MobileHome, { MobileHomeSkeleton } from "@/components/Admin/home/MobileHome";

// Render on each request to read fresh data from the DB; never prerender at
// build time (the build has no database connection).
export const dynamic = "force-dynamic";

// Phones: the bank-app style home. Tablets and desktop: the sales dashboard
// (on phones it is at /admin/dashboard). A phone gets only its own home, so it
// doesn't wait for the dashboard's data; for anything else both are sent and
// the screen width decides.
export default async function AdminHome() {
  const home = (
    <Suspense fallback={<MobileHomeSkeleton />}>
      <MobileHome />
    </Suspense>
  );
  if (isPhone((await headers()).get("user-agent"))) return home;
  return (
    <>
      <div className="md:hidden">{home}</div>
      <div className="hidden md:block">
        <Suspense fallback={<PageSkeleton stats={4} list="chart" />}>
          <DashboardView />
        </Suspense>
      </div>
    </>
  );
}
