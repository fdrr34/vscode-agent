import esbuild from 'esbuild';
const isWatch = process.argv.includes('--watch');
const isProd = process.argv.includes('--production');
const buildOptions = {
  entryPoints: ['src/extension.ts'],
  bundle: true,
  outfile: 'dist/extension.js',
  external: ['vscode'],
  format: 'cjs',
  platform: 'node',
  target: 'node18',
  sourcemap: !isProd,
  minify: isProd,
  treeShaking: true,
  logLevel: 'info',
};
if (isWatch) {
  const ctx = await esbuild.context(buildOptions);
  await ctx.watch();
  console.log('[forge-agent] Watching extension host...');
} else {
  await esbuild.build(buildOptions);
  console.log('[forge-agent] Extension host build complete.');
}
