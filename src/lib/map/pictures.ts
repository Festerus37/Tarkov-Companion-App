// Location cards for the map pickers.
//
// Pictures and stats come from Tomas's own screenshots of the in-game raid
// screen (PVE, 2026-12-11), cropped into public/maps/. Labyrinth and
// Icebreaker weren't in that set, so they use pictures from the Escape from
// Tarkov Wiki (escapefromtarkov.fandom.com, CC BY-SA 3.0), loaded on demand.

const WIKI = 'https://static.wikia.nocookie.net/escapefromtarkov_gamepedia/images';

export interface LocationCard {
  picture?: string;
  /** In-game difficulty label. */
  difficulty?: string;
  /** In-game PVE raid time (minutes) and player count, from the raid screen. */
  pveMinutes?: number;
  pvePlayers?: string;
  fromWiki?: boolean;
}

const local = (name: string, difficulty: string, pveMinutes: number, pvePlayers: string): LocationCard => ({
  picture: `/maps/${name}.jpg`,
  difficulty,
  pveMinutes,
  pvePlayers,
});

const CARDS: Record<string, LocationCard> = {
  customs: local('customs', 'Normal', 25, '10-12'),
  factory: local('factory', 'Breeze', 15, '7-8'),
  'ground-zero': local('ground-zero', 'Insane', 35, '9-12'),
  interchange: local('interchange', 'Hard', 35, '11-15'),
  lighthouse: local('lighthouse', 'Hard', 30, '10-12'),
  reserve: local('reserve', 'Hard', 27, '9-11'),
  shoreline: local('shoreline', 'Hard', 35, '10-14'),
  'streets-of-tarkov': local('streets-of-tarkov', 'Insane', 50, '12-16'),
  'the-lab': local('the-lab', 'Insane', 30, '8-10'),
  woods: local('woods', 'Normal', 25, '10-14'),
  terminal: local('terminal', 'Insane', 45, '1-5'),
  'the-labyrinth': { picture: `${WIKI}/a/a3/The_Labyrinth_Showcase_1.png/revision/latest/scale-to-width-down/640`, fromWiki: true },
  icebreaker: { picture: `${WIKI}/1/10/Icebreaker_Showcase_1.png/revision/latest/scale-to-width-down/640`, fromWiki: true },
};

export const locationCard = (normalizedName: string): LocationCard => CARDS[normalizedName] ?? {};
export const PICTURE_CREDIT = 'Labyrinth and Icebreaker pictures: Escape from Tarkov Wiki (CC BY-SA)';
export const PICTURE_CREDIT_LINK = 'https://escapefromtarkov.fandom.com/wiki/Map_of_Tarkov';
