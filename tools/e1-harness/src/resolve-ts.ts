/**
 * Sprint 7.2: lets `pnpm e1` load the app's own modules as the checks run them. The app imports its TypeScript
 * files with no extension (`./fly`, `../../../shared/fly`), which Vite resolves and Node's own loader doesn't: since
 * 7.7, `src/main/agents/claude/fly.ts` imports a value that way, and `pnpm e1` stopped at its first import. Loaded
 * with `node --import`, before the harness: a relative import that isn't found is tried again as `<name>.ts`.
 */
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      const relative = specifier.startsWith('./') || specifier.startsWith('../');
      const bare = !/\.[cm]?[jt]sx?$/.test(specifier);
      const missing = (error as { code?: string }).code === 'ERR_MODULE_NOT_FOUND';
      if (relative && bare && missing) return nextResolve(`${specifier}.ts`, context);
      throw error;
    }
  },
});
