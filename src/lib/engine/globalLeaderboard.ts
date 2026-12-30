import { usersCol } from "@/lib/db/collections";
import type { Filter } from "mongodb";
import type { UserDoc } from "@/types/domain";

export interface LeaderboardRow {
  nickname: string;
  points: number;
}

export interface GlobalLeaderboard {
  overall: LeaderboardRow[];
  garam: LeaderboardRow[];
  connect4: LeaderboardRow[];
  jodi: LeaderboardRow[];
  paanch: LeaderboardRow[];
}

const LIMIT = 20;

/**
 * Cross-account rankings, read fresh from `users` every call (no cached
 * nickname snapshot, unlike PlayerDoc) so a rename shows up immediately.
 * Only accounts that finished onboarding (have a nickname) are ranked.
 */
export async function buildGlobalLeaderboard(): Promise<GlobalLeaderboard> {
  return buildLeaderboard({ nicknameKey: { $ne: null } });
}

/**
 * Same shape as buildGlobalLeaderboard, scoped to one area's player accounts --
 * backs the leaderboard's opt-in "nearby" view. `userIds` comes from a GARAM
 * group's PlayerDocs for the caller's resolved area.
 */
export async function buildLeaderboardForUserIds(userIds: string[]): Promise<GlobalLeaderboard> {
  if (userIds.length === 0) return { overall: [], garam: [], connect4: [], jodi: [], paanch: [] };
  return buildLeaderboard({ nicknameKey: { $ne: null }, _id: { $in: userIds } });
}

async function buildLeaderboard(onboarded: Filter<UserDoc>): Promise<GlobalLeaderboard> {
  const users = await usersCol();

  const [overall, garam, connect4, jodi, paanch] = await Promise.all([
    users
      .aggregate<{ nickname: string; points: number }>([
        { $match: onboarded },
        { $addFields: { points: { $add: ["$garamPoints", "$c4Points", "$jodiPoints", "$paanchPoints"] } } },
        { $sort: { points: -1 } },
        { $limit: LIMIT },
        { $project: { _id: 0, nickname: 1, points: 1 } },
      ])
      .toArray(),
    users
      .find(onboarded, { sort: { garamPoints: -1 }, limit: LIMIT, projection: { _id: 0, nickname: 1, garamPoints: 1 } })
      .toArray() as unknown as Promise<Array<{ nickname: string; garamPoints: number }>>,
    users
      .find(onboarded, { sort: { c4Points: -1 }, limit: LIMIT, projection: { _id: 0, nickname: 1, c4Points: 1 } })
      .toArray() as unknown as Promise<Array<{ nickname: string; c4Points: number }>>,
    users
      .find(onboarded, { sort: { jodiPoints: -1 }, limit: LIMIT, projection: { _id: 0, nickname: 1, jodiPoints: 1 } })
      .toArray() as unknown as Promise<Array<{ nickname: string; jodiPoints: number }>>,
    users
      .find(onboarded, { sort: { paanchPoints: -1 }, limit: LIMIT, projection: { _id: 0, nickname: 1, paanchPoints: 1 } })
      .toArray() as unknown as Promise<Array<{ nickname: string; paanchPoints: number }>>,
  ]);

  return {
    overall: overall.map((u) => ({ nickname: u.nickname, points: u.points })),
    garam: garam.map((u) => ({ nickname: u.nickname, points: u.garamPoints })),
    connect4: connect4.map((u) => ({ nickname: u.nickname, points: u.c4Points })),
    jodi: jodi.map((u) => ({ nickname: u.nickname, points: u.jodiPoints })),
    paanch: paanch.map((u) => ({ nickname: u.nickname, points: u.paanchPoints })),
  };
}
