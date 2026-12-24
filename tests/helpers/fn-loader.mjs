// Node module hook: the edge function imports supabase-js from esm.sh; the tests
// give it the in-memory stand-in instead.
export async function resolve(spec, ctx, next) {
  if (spec.startsWith('https://esm.sh/@supabase/supabase-js')) return { url: new URL('./fake-supabase.mjs', import.meta.url).href, shortCircuit: true };
  return next(spec, ctx);
}
