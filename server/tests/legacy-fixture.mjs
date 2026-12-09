import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function makeLegacyFixture(configDirectory) {
  const levelPath = join(configDirectory, 'levels/garage_night.json');
  const level = JSON.parse(await readFile(levelPath, 'utf8'));
  await rm(join(configDirectory, 'maps'), { force: true, recursive: true });
  delete level.preplaced;
  delete level.spawnRules;
  level.maxAlivePerPlayer = 5;
  level.waves[0].batches = level.waves[0].batches.slice(0, 2);
  level.wandering = {
    enemyId: 'zombie_common', startsAtMs: 20000, intervalMs: 55000, endsBeforeMs: 400000,
    sides: ['west', 'east'],
  };
  await writeFile(levelPath, JSON.stringify(level, null, 2) + '\n');
}
