import PageSkeleton from "@/components/Admin/ui/PageSkeleton";
// Any admin page without a loading.tsx of its own.

export default function Loading() {
  return <PageSkeleton stats={3} />;
}
