// Picture of a hideout station from the EFT wiki (CC BY-SA): the lead image
// of the station's own page, if it has one.
import { cached } from './cache';
import { httpText } from './http';
import { WIKI_HOST } from './wiki';

const WEEK = 7 * 24 * 3600_000;

export async function loadStationPhoto(name: string): Promise<string | null> {
  const res = await cached<string | null>(`wikistation1:${name}`, WEEK, async () => {
    const url =
      `${WIKI_HOST}/api.php?action=query&prop=pageimages&piprop=thumbnail&pithumbsize=640&format=json&formatversion=2&redirects=1&origin=*` +
      `&titles=${encodeURIComponent(name)}`;
    const json = JSON.parse(await httpText(url));
    const page = json.query?.pages?.[0];
    // A redirect to the general Hideout page would give every station the same picture.
    if (!page || page.missing || /^hideout$/i.test(page.title ?? '')) return null;
    const src: string = page.thumbnail?.source ?? '';
    return /^https:\/\/static\.wikia\.nocookie\.net\//.test(src) ? src : null;
  });
  return res.value;
}
