import PageSkeleton from "@/components/Admin/ui/PageSkeleton";

export default function Loading() {
  return <PageSkeleton stats={3} actions={1} list="cards" />;
}
