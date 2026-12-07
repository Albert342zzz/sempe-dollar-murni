-- Lock every table off the public Supabase Data API. With RLS on and no
-- policies, the anon and authenticated roles can neither read nor write.
-- The app is unaffected: Prisma connects as the owner role, which bypasses
-- RLS, and the browser only uses Supabase for auth.
ALTER TABLE "Faq" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Flavor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FlavorPrice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GalleryImage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Order" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OrderItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Outlet" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SalesRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SalesReport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SiteEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Size" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UserInvite" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UserProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY;
