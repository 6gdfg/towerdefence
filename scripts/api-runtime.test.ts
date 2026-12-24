import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';
import ts from 'typescript';

const exec = promisify(execFile);

test('serverless API entries and their compiled imports load under native Node ESM without Vite or tsx', async () => {
  const root = process.cwd();
  const output = await mkdtemp(path.join(root, 'node_modules/.td-api-runtime-'));
  await writeFile(path.join(output, 'package.json'), JSON.stringify({ type: 'module' }));
  const compiled = new Set<string>();
  const compile = async (sourceFile: string) => {
    if (compiled.has(sourceFile)) return;
    compiled.add(sourceFile);
    const source = await readFile(sourceFile, 'utf8');
    const { outputText, diagnostics } = ts.transpileModule(source, {
      fileName: sourceFile, reportDiagnostics: true,
      compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
    });
    assert.equal(diagnostics?.length ?? 0, 0, sourceFile);
    const target = path.join(output, path.relative(root, sourceFile).replace(/\.tsx?$/, '.js'));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, outputText);
    // Follow only emitted imports so type-only frontend dependencies are excluded.
    const parsed = ts.createSourceFile(target, outputText, ts.ScriptTarget.ES2020, true, ts.ScriptKind.JS);
    for (const statement of parsed.statements) {
      if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
      const specifier = statement.moduleSpecifier;
      if (!specifier || !ts.isStringLiteral(specifier) || !specifier.text.startsWith('.')) continue;
      const resolved = path.resolve(path.dirname(sourceFile), specifier.text);
      const dependency = resolved.endsWith('.js') ? resolved.slice(0, -3) + '.ts'
        : path.extname(resolved) ? resolved : resolved + '.ts';
      assert.ok(dependency.startsWith(root + path.sep), dependency);
      await compile(dependency);
    }
  };
  const entries = (await readdir(path.join(root, 'api'))).filter(file => file.endsWith('.ts') && !file.startsWith('_'));
  for (const entry of entries) await compile(path.join(root, 'api', entry));
  const urls = entries.map(entry => './api/' + entry.replace(/\.ts$/, '.js'));
  const script = 'for (const file of ' + JSON.stringify(urls) + ') {'
    + ' const module = await import(file);'
    + " if (typeof module.default !== 'function') throw new Error('Missing API handler: ' + file);"
    + " } console.log('Loaded " + entries.length + " serverless API handlers');";
  const result = await exec(process.execPath, ['--input-type=module', '-e', script], {
    cwd: output, timeout: 30000,
    env: { ...process.env, NODE_OPTIONS: '', DATABASE_URL: '', POSTGRES_URL: '', NODE_ENV: 'production' },
  });
  assert.match(result.stdout, /Loaded \d+ serverless API handlers/);
});
