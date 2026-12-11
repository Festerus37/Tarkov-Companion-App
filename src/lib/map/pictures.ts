// Location pictures for the map pickers, from the Escape from Tarkov Wiki
// (escapefromtarkov.fandom.com, CC BY-SA 3.0). Loaded on demand from the
// wiki's image CDN and cached by the webview; the card still works without one.

const W = 'https://static.wikia.nocookie.net/escapefromtarkov_gamepedia/images';
const pic = (path: string) => `${W}/${path}/revision/latest/scale-to-width-down/640`;

const PICTURES: Record<string, string> = {
  customs: pic('6/67/Customs_Showcase_1.png'),
  factory: pic('f/f1/Factory_Showcase_1.png'),
  'ground-zero': pic('b/bc/Ground_Zero_Showcase_1.png'),
  interchange: pic('7/7d/Interchange_Showcase_1.png'),
  lighthouse: pic('2/2e/Lighthouse_Showcase_1.png'),
  reserve: pic('0/02/Reserve_Showcase_1.png'),
  shoreline: pic('d/dc/Shoreline_Showcase_1.png'),
  'streets-of-tarkov': pic('c/c1/Streets_of_Tarkov_Showcase_1.png'),
  'the-lab': pic('5/5e/The_Lab_Showcase_1.png'),
  'the-labyrinth': pic('a/a3/The_Labyrinth_Showcase_1.png'),
  woods: pic('4/46/Woods_Showcase_1.png'),
  terminal: pic('c/c0/Terminal_Showcase_1.jpg'),
  icebreaker: pic('1/10/Icebreaker_Showcase_1.png'),
};

export const mapPicture = (normalizedName: string): string | undefined => PICTURES[normalizedName];
export const PICTURE_CREDIT = 'Location pictures: Escape from Tarkov Wiki (CC BY-SA)';
export const PICTURE_CREDIT_LINK = 'https://escapefromtarkov.fandom.com/wiki/Map_of_Tarkov';
