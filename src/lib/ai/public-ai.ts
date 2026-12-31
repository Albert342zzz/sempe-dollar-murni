// "Mbak Sempe" on the website: the chat and the flavor finder. Every visitor's
// question costs money, so the real site only has it with PUBLIC_AI=on; the
// demo always shows it. The pages are made during the build: build again after
// changing it.
export function publicAi(env: Record<string, string | undefined> = process.env): boolean {
  return env.DEMO_MODE === "true" || env.PUBLIC_AI?.trim().toLowerCase() === "on";
}
