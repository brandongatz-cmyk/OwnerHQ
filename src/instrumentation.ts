/** On first start, print the one-time setup token to the server log. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { needsSetup, setupToken } = await import("./lib/auth/owners.ts");
  if (needsSetup()) setupToken();
}
