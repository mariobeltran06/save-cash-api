import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const SOURCE = join(import.meta.dirname, '../src');

/** The classes of the files: the CLI reads them compiled, from `dist/`. */
export const load = async (files: string[]) =>
  (
    await Promise.all(
      files.map(
        async (file) =>
          (await import(join(SOURCE, file))) as Record<string, unknown>,
      ),
    )
  )
    .flatMap((module) => Object.values(module))
    .filter((value) => typeof value === 'function');

export const filesOf = (folder: string, end: string) =>
  readdirSync(join(SOURCE, folder), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith(end))
    .map((file) => join(folder, file))
    .sort();
