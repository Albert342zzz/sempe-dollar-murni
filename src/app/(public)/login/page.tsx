import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import DemoLoginButton from "@/components/Auth/DemoLoginButton";
import LoginForm from "@/components/Auth/LoginForm";
import { eloquia } from "@/lib/fonts";
import { isDemoMode } from "@/lib/demo/guard";
import { ADMIN_ONLY_MESSAGE, ONLINE_ORDERS } from "@/lib/features";

export const metadata: Metadata = {
  title: "Masuk",
  description: "Masuk ke akun Sempe Dollar Murni Anda.",
};

// Set by the sign-in routes (app/auth).
const ERRORS: Record<string, string> = {
  auth: "Gagal masuk. Silakan coba lagi.",
  "admin-only": ADMIN_ONLY_MESSAGE,
  "not-set": "Login Google belum diatur di server ini.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const { error } = await searchParams;
  const message = typeof error === "string" ? ERRORS[error] : undefined;

  return (
    <main className="bg-cream-soft">
      <section className="flex min-h-[calc(100vh-80px)] items-center justify-center px-6 py-16">
        <div className="w-full max-w-md rounded-3xl border border-brown/15 bg-cream p-8 shadow-sm md:p-10">
          <div className="text-center">
            <Link href="/" className="inline-block">
              <Image
                src="/images/logo/logo.png"
                alt="Sempe Dollar Murni"
                width={140}
                height={56}
                className="mx-auto h-14 w-auto object-contain"
              />
            </Link>

            <h1
              className={`${eloquia.className} mt-5 text-3xl font-semibold md:text-4xl`}
            >
              {ONLINE_ORDERS ? "Masuk" : "Masuk Admin"}
            </h1>
            <p className="mt-2 text-sm text-ink/60">
              {ONLINE_ORDERS
                ? "Login agar memesan lebih mudah — pilih banyak rasa sekaligus, pakai keranjang, dan lihat riwayat pesananmu. Tanpa login pun tetap bisa pesan langsung via WhatsApp."
                : "Khusus pengelola Sempe Dollar Murni. Untuk memesan tidak perlu masuk, cukup lewat WhatsApp."}
            </p>
          </div>

          {message && (
            <p role="alert" className="mt-6 rounded-2xl bg-terracotta/10 px-4 py-3 text-center text-sm text-ink">
              {message}
            </p>
          )}

          {isDemoMode() && <DemoLoginButton />}

          <div className="mt-8">
            <LoginForm />
          </div>

          {ONLINE_ORDERS && (
            <p className="mt-6 text-center text-sm text-ink/60">
              Belum punya akun?{" "}
              <Link href="/register" className="font-medium text-terracotta hover:text-brown">
                Daftar di sini
              </Link>
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
