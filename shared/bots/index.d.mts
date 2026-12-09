import type { MatchState, RoomState, UpgradeAttribute } from '../../client/src/protocol.js';

export type BotInput =
  | { type: 'player.move'; dx: number; dy: number }
  | { type: 'player.fire' | 'player.look'; held: true; dx: number; dy: number }
  | { type: 'player.fire' | 'player.look'; held: false }
  | { type: 'player.interact'; held: boolean }
  | { type: 'player.allocate'; stat: UpgradeAttribute; requestId: string }
  | { type: 'player.useSkill'; skillId: string; requestId: string };

export const botClasses: readonly string[];
export function createBot(room: RoomState): { step(frame: MatchState): BotInput[] };
