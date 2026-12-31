import { afterEach, expect, it, vi } from "vitest";
import { POST as chat } from "@/app/api/chat/route";
import { POST as recommend } from "@/app/api/recommend/route";
import { publicAi } from "./public-ai";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
afterEach(() => vi.unstubAllEnvs());

it("is on for the demo, and elsewhere only when asked for", () => {
  expect(publicAi({ DEMO_MODE: "true" })).toBe(true);
  expect(publicAi({ PUBLIC_AI: "on" })).toBe(true);
  expect(publicAi({})).toBe(false);
  expect(publicAi({ DEMO_MODE: "false", PUBLIC_AI: "off" })).toBe(false);
});

it("also closes the addresses behind it, so nobody can run up costs", async () => {
  vi.stubEnv("DEMO_MODE", "");
  vi.stubEnv("PUBLIC_AI", "");
  const ask = (body: unknown) => new Request("http://site.example/api", { method: "POST", body: JSON.stringify(body) });
  expect((await chat(ask({ messages: [{ role: "user", content: "halo" }] }))).status).toBe(404);
  expect((await recommend(ask({ preference: "manis" }))).status).toBe(404);
});
