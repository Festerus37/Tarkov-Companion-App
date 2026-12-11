// GraphQL queries against https://api.tarkov.dev/graphql
// ARGS is replaced with gameMode/lang/limit/offset before sending (see withArgs).
//
// Why pages: tarkov.dev serves repeated queries from cache, but a query it has
// not seen is computed by their origin server under a 20 s limit. One giant
// "all tasks with all objectives" query blew that limit and came back as
// "GraphQL server unavailable" (HTTP 422/503). Small pages stay well under it.
// Schema reference: https://github.com/the-hideout/tarkov-api (schema-static.mjs)

const POS = 'x y z';
const MAPREF = 'id name normalizedName';
const ITEM = 'id name shortName iconLink';
const ZONES = `zones { id map { ${MAPREF} } position { ${POS} } outline { ${POS} } top bottom }`;
const KEYS = `requiredKeys { ${ITEM} }`;

export const MAPS_QUERY = `
query Maps {
  maps(ARGS) {
    id name normalizedName description wiki raidDuration players enemies
    bosses {
      boss { id name normalizedName imagePortraitLink }
      spawnChance
      spawnLocations { spawnKey name chance }
    }
    spawns { zoneName sides categories position { ${POS} } }
    extracts { id name faction position { ${POS} } outline { ${POS} } top bottom }
    transits { id description conditions map { ${MAPREF} } position { ${POS} } }
  }
}`;

/** Heavier per-map extras, fetched separately and allowed to fail. */
export const MAP_EXTRAS_QUERY = `
query MapExtras {
  maps(ARGS) {
    id
    locks { lockType needsPower key { ${ITEM} } position { ${POS} } }
    lootContainers { lootContainer { id name normalizedName } position { ${POS} } }
  }
}`;

export const TASKS_QUERY = `
query Tasks {
  tasks(ARGS) {
    id name normalizedName experience wikiLink taskImageLink minPlayerLevel
    kappaRequired lightkeeperRequired factionName
    trader { id name normalizedName imageLink }
    map { ${MAPREF} }
    taskRequirements { task { id name } status }
    objectives {
      __typename id type description optional
      maps { ${MAPREF} }
      ... on TaskObjectiveBasic { ${ZONES} ${KEYS} }
      ... on TaskObjectiveItem { items { ${ITEM} } count foundInRaid ${ZONES} ${KEYS} }
      ... on TaskObjectiveQuestItem {
        questItem { ${ITEM} } count
        possibleLocations { map { ${MAPREF} } positions { ${POS} } }
        ${ZONES} ${KEYS}
      }
      ... on TaskObjectiveMark { markerItem { ${ITEM} } ${ZONES} ${KEYS} }
      ... on TaskObjectiveShoot { targetNames count zoneNames ${ZONES} ${KEYS} }
      ... on TaskObjectiveExtract { exitName zoneNames count ${KEYS} }
      ... on TaskObjectiveUseItem { useAny { ${ITEM} } count zoneNames ${ZONES} ${KEYS} }
      ... on TaskObjectivePlayerLevel { playerLevel }
    }
  }
}`;

export const withArgs = (query: string, mode: 'pve' | 'regular', limit: number, offset: number) =>
  query.replace('ARGS', `gameMode: ${mode}, lang: en, limit: ${limit}, offset: ${offset}`);

/**
 * Loose loot spawn points per map (which items can appear where). Big, so it
 * is only fetched when the Raid Planner shows Cart items, one map per page.
 */
export const LOOSE_LOOT_QUERY = `
query LooseLoot {
  maps(ARGS) {
    id
    lootLoose { items { id } position { ${POS} } }
  }
}`;
