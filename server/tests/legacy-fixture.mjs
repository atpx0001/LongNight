import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function makeLegacyFixture(configDirectory) {
  const levelPath = join(configDirectory, 'levels/garage_night.json');
  const level = JSON.parse(await readFile(levelPath, 'utf8'));
  const fixture = JSON.parse(await readFile(new URL('./fixtures/legacy-level.json', import.meta.url), 'utf8'));
  await rm(join(configDirectory, 'maps'), { force: true, recursive: true });
  delete level.preplaced;
  delete level.spawnRules;
  delete level.ammoRoute;
  Object.assign(level, fixture);
  await writeFile(levelPath, JSON.stringify(level, null, 2) + '\n');
}
