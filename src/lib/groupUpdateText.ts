import type { GroupView } from "@/lib/engine/view";

/** "Copy group update" button text, e.g. "GARAM Day 12. 3 more people before midnight. Rajat has the core." */
export function buildGroupUpdateText(view: GroupView): string {
  const parts = [`GARAM Day ${view.streakDay}.`];

  if (view.morePeopleNeeded > 0) {
    parts.push(`${view.morePeopleNeeded} more ${view.morePeopleNeeded === 1 ? "person" : "people"} before midnight.`);
  } else {
    parts.push("Today's target is met.");
  }

  if (view.core.state === "held" && view.core.holderNickname) {
    parts.push(`${view.core.holderNickname} has the core.`);
  } else if (view.core.state === "free") {
    parts.push("The core is free -- someone should take it.");
  } else if (view.core.state === "melted") {
    parts.push("The core just melted.");
  } else if (view.core.holderNickname) {
    parts.push(`${view.core.holderNickname} is about to pass the core.`);
  }

  return parts.join(" ");
}
