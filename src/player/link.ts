import { uid } from '../model/factory';
import type { Id } from '../model/types';
import type { Command } from './commands';
import type { PlaySnapshot } from './snapshot';
import type { InkOp, Laser } from './ink';

/**
 * Messages between the presenter's window and the audience's window. The presenter decides everything; the audience shows
 * it and passes on its own clicks and keys.
 */
export type ToAudience =
  | { t: 'state'; snapshot: PlaySnapshot; calm: boolean }
  | { t: 'ink'; change: InkOp }
  | { t: 'laser'; laser: Laser | null }
  | { t: 'ping' }
  | { t: 'end' };
export type ToPresenter =
  | { t: 'hello' }
  | { t: 'command'; command: Command }
  | { t: 'pong'; fullscreen: boolean }
  | { t: 'bye' };

interface Envelope<T> { session: string; to: 'audience' | 'presenter'; from: string; body: T }

const channelName = (deckId: Id): string => `ks-show-${deckId}`;

/** One end of the connection. `session` keeps two shows of the same deck apart. */
export class ShowLink<Out, In> {
  private readonly channel: BroadcastChannel | null;
  readonly me = uid(8);
  private readonly side: 'audience' | 'presenter';
  session: string;

  constructor(deckId: Id, session: string, side: 'audience' | 'presenter', onMessage: (body: In, from: string) => void) {
    this.side = side;
    this.session = session;
    this.channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(channelName(deckId));
    if (this.channel) {
      this.channel.onmessage = event => {
        const message = event.data as Envelope<In>;
        if (message.to !== side) return;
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
