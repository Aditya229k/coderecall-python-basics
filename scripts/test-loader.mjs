/* Node loader: redirect the real Supabase client to the test double. */
export async function resolve(specifier, context, nextResolve) {
  if (specifier.endsWith("lib/supabase-client.js")) {
    return {
      url: new URL("./fake-supabase.mjs", import.meta.url).href,
      shortCircuit: true,
    };
  }
  return nextResolve(specifier, context);
}
