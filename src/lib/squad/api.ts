// Squad sync backend: Supabase Postgres functions (supabase/squad.sql), called
// through PostgREST with the public "publishable" key. Never the secret key.

import { httpText } from '../api/http';

export const SUPABASE_URL = 'https://yimfbtjzbzhvmokfppeb.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_hru2ofaTLKn5Szq1BkchPA_6VKzy3zW';

/** Error codes raised by the SQL functions. */
export type SquadErrorCode = 'bad_code' | 'squad_full' | 'not_member' | 'not_admin' | 'slot_taken' | 'too_big' | 'setup' | 'network';

export class SquadError extends Error {
  constructor(
    public code: SquadErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const MESSAGES: Record<SquadErrorCode, string> = {
  bad_code: 'No squad with that code.',
  squad_full: 'That squad is full (5 players).',
  not_member: 'You are no longer in this squad.',
  not_admin: 'Only the squad leader can do that.',
  slot_taken: 'Someone already has that colour.',
  too_big: 'Too much data to sync.',
  setup: 'The squad database is not set up yet.',
  network: 'Squad server unreachable.',
};

export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  let text: string;
  try {
    text = await httpText(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, JSON.stringify(args), { apikey: PUBLISHABLE_KEY });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    for (const code of Object.keys(MESSAGES) as SquadErrorCode[]) {
      if (code !== 'setup' && code !== 'network' && msg.includes(code)) throw new SquadError(code, MESSAGES[code]);
    }
    // PostgREST: function missing from the schema cache = SQL never ran.
    if (/PGRST202|Could not find the function|HTTP 404/.test(msg)) throw new SquadError('setup', MESSAGES.setup);
    throw new SquadError('network', `${MESSAGES.network} (${msg.slice(0, 160)})`);
  }
  return (text ? JSON.parse(text) : null) as T;
}
