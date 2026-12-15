// Turns tracked quests into Raid Planner inputs for one map.

import type { GameMap, Objective, Task } from '../api/types';
import { objectivePositions } from '../map/markers';
import type { ExitOption, StopGroup } from './route';

export interface LooseObjective {
  task: Task;
  objective: Objective;
}

export interface PlannerInput {
  /** Objectives with known spots on this map: these get routed. */
  groups: StopGroup[];
  /** Objectives for this map without a known spot (kill 5 scavs, find an item...). */
  anywhere: LooseObjective[];
  /** Extract names a tracked quest wants you to leave through. */
  requiredExits: { exitName: string; task: Task }[];
}

const onMap = (o: Objective, map: GameMap) => (o.maps ?? []).some((m) => m.id === map.id);

export function buildPlannerInput(tasks: Task[], map: GameMap, doneObjectives: Set<string>): PlannerInput {
  const groups: StopGroup[] = [];
  const anywhere: LooseObjective[] = [];
  const requiredExits: PlannerInput['requiredExits'] = [];
  for (const task of tasks) {
    for (const o of task.objectives) {
      if (!o || doneObjectives.has(o.id)) continue;
      if (o.__typename === 'TaskObjectiveExtract') {
        if (o.exitName && (onMap(o, map) || task.map?.id === map.id)) requiredExits.push({ exitName: o.exitName, task });
        continue;
      }
      const spots = objectivePositions(o, map.id);
      if (spots.length) {
        groups.push({
          id: o.id,
          taskId: task.id,
          objectiveId: o.id,
          title: task.name,
          description: o.description,
          optional: o.optional,
          candidates: spots,
        });
      } else if (onMap(o, map)) {
        anywhere.push({ task, objective: o });
      }
    }
  }
  return { groups, anywhere, requiredExits };
}

/** Exfils a PMC can use: PMC and shared (co-op) extracts. */
export function pmcExits(map: GameMap): ExitOption[] {
  return (map.extracts ?? [])
    .filter((e) => e.position && (e.faction ?? '').toLowerCase() !== 'scav')
    .map((e) => ({
      id: e.id,
      name: e.name ?? 'Extract',
      pos: e.position!,
      // co-op (shared PMC + Scav) extracts: shown and pickable, never chosen by Auto (Tomas)
      coop: (e.faction ?? '').toLowerCase() === 'shared' || /co-?op/i.test(e.name ?? ''),
    }));
}

/** Does a tracked quest have anything to route or do on this map? */
export function questRelevantOn(task: Task, map: GameMap) {
  return task.objectives.some((o) => o && (onMap(o, map) || objectivePositions(o, map.id).length > 0)) || task.map?.id === map.id;
}
