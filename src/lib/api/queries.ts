// GraphQL queries against https://api.tarkov.dev/graphql
// Schema reference: https://github.com/the-hideout/tarkov-api (schema-static.mjs)

const POS = 'x y z';
const MAPREF = 'id name normalizedName';
const ITEM = 'id name shortName iconLink';
const ZONES = `zones { id map { ${MAPREF} } position { ${POS} } outline { ${POS} } top bottom }`;
const KEYS = `requiredKeys { ${ITEM} }`;

export const MAPS_QUERY = `
query Maps($gameMode: GameMode) {
  maps(gameMode: $gameMode, lang: en) {
    id name normalizedName description wiki raidDuration players enemies
    bosses {
      boss { id name normalizedName imagePortraitLink }
      spawnChance
      spawnLocations { spawnKey name chance }
    }
    spawns { zoneName sides categories position { ${POS} } }
    extracts { id name faction position { ${POS} } outline { ${POS} } top bottom }
    transits { id description conditions map { ${MAPREF} } position { ${POS} } }
    locks { lockType needsPower key { ${ITEM} } position { ${POS} } }
    lootContainers { lootContainer { id name normalizedName } position { ${POS} } }
  }
}`;

export const TASKS_QUERY = `
query Tasks($gameMode: GameMode) {
  tasks(gameMode: $gameMode, lang: en) {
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
