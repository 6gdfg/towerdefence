import { isEndlessSnapshot, restoreEndlessSnapshot, type EndlessSnapshot } from '../../shared/endlessSave';
import { createEndlessModeWave, ENDLESS_MODE_LIVES, ENDLESS_MODE_SPECIAL_ENEMY_CHANCE, ENDLESS_MODE_START_GOLD } from './funModes';
import { MAPS, SPIRAL_MAP_ID, getPlantGrid } from './maps';
import { normalizeMapPaths } from './mapPath';
import { useTDStore } from './store';

export function restoreEndlessGame(snapshot: EndlessSnapshot) {
  if (!isEndlessSnapshot(snapshot)) throw new Error('存档数据损坏或版本不兼容。');
  const map = MAPS.find(candidate => candidate.id === snapshot.mapId && candidate.id !== SPIRAL_MAP_ID);
  if (!map) throw new Error('存档使用的地图已不可用，请开始新的一局。');
  const paths = normalizeMapPaths(map.path);
  if (snapshot.state.enemies.some(enemy => !paths[enemy.pathId] || enemy.pathIndex >= paths[enemy.pathId].length - 1)
    || snapshot.state.windWalls.some(wall => !paths[wall.pathId] || wall.pathIndex >= paths[wall.pathId].length - 1)) {
    throw new Error('存档的道路数据与当前地图不兼容。');
  }
  useTDStore.getState().loadLevel({ startGold: ENDLESS_MODE_START_GOLD, lives: ENDLESS_MODE_LIVES, waves: snapshot.state.waves },
    { path: map.path, size: map.size, roadWidthCells: map.roadWidthCells, plantGrid: getPlantGrid(map) }, {
      mode: 'endless', towerLevels: snapshot.state.towerLevelMap,
      restrictions: snapshot.state.restrictions,
      allowedPlants: snapshot.state.availablePlants, allowedElements: snapshot.state.availableElements,
      specialEnemyConfig: { enabled: true, type: 'charityAmbassador', chance: ENDLESS_MODE_SPECIAL_ENEMY_CHANCE },
      endlessWaveFactory: createEndlessModeWave,
    });
  useTDStore.setState(restoreEndlessSnapshot(snapshot));
}
