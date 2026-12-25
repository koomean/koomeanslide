import { uid } from '../model/factory';
import type { Id } from '../model/types';
import type { Command } from './commands';
import type { PlaySnapshot } from './snapshot';
import type { InkOp, Laser } from './ink';
import type { ShowTimer } from './timer';

/**
 * Messages between the presenter's window and the audience's window. The presenter decides everything; the audience shows
 * it and passes on its own clicks and keys. A show can have a second console, as when its tab is duplicated. Consoles hear what
 * the others tell the audience, so all of them stay in step.
 */
export type ToAudience =
  /** `at` is from a Newest */
  | { t: 'state'; snapshot: PlaySnapshot; calm: boolean; at: number }
  | { t: 'ink'; change: InkOp }
  | { t: 'laser'; laser: Laser | null }
  | { t: 'ping' }
  | { t: 'end' }
  // The rest is between consoles. A new one asks where the show is, also when it does not know which show that would be.
  | { t: 'join' }
  /** the answer to a console of no show: this one is on, with an audience */
  | { t: 'running' }
  | { t: 'timer'; timer: ShowTimer };
export type ToPresenter =
  | { t: 'hello' }
  | { t: 'command'; command: Command }
  | { t: 'pong'; fullscreen: boolean }
  /** the slide has been shown for its time and should move on by itself */
  | { t: 'due' }
  | { t: 'bye' };

interface Envelope<T> { session: string; to: 'audience' | 'presenter'; from: string; body: T }

const channelName = (deckId: Id): string => `ks-show-${deckId}`;

/**
 * Finds the newest of the states that consoles send. When two of them move on in the same moment their messages cross, and
 * without this they would swap places instead of agreeing.
 */
export class Newest {
  private at = 0;
  /** The mark for a state of one's own. The fraction tells two states of the same millisecond apart. */
  mark(): number { return this.at = Math.max(Date.now(), this.at) + Math.random(); }
  /** False for a state that is older than what is known. Much older means that the clock was set back. */
  take(at: number): boolean {
    if (at < this.at && this.at - at < 60_000) return false;
    this.at = at;
    return true;
  }
}

/** One end of the connection. `session` keeps two shows of the same deck apart. */
export class ShowLink<Out, In> {
  private readonly channel: BroadcastChannel | null;
  readonly me = uid(8);
  private readonly side: 'audience' | 'presenter';
  session: string;

  /** `onPeer` hears what other windows on the same side send, whatever show of this deck they belong to. */
  constructor(deckId: Id, session: string, side: 'audience' | 'presenter', onMessage: (body: In, from: string) => void, onPeer?: (body: Out, session: string) => void) {
    this.side = side;
    this.session = session;
    this.channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(channelName(deckId));
    if (this.channel) {
      this.channel.onmessage = event => {
        const message = event.data as Envelope<In>;
        if (message.to !== side) { onPeer?.((event.data as Envelope<Out>).body, message.session); return; }
        // An audience page opened by hand has no session and joins the show that answers first.
        if (side === 'audience' && !this.session) this.session = message.session;
        if (message.session && this.session && message.session !== this.session) return;
        onMessage(message.body, message.from);
      };
    }
  }
  send(body: Out): void {
    const message: Envelope<Out> = { session: this.session, to: this.side === 'audience' ? 'presenter' : 'audience', from: this.me, body };
    this.channel?.postMessage(message);
  }
  close(): void { this.channel?.close(); }
}

export type PresenterLink = ShowLink<ToAudience, ToPresenter>;
export type AudienceLink = ShowLink<ToPresenter, ToAudience>;
