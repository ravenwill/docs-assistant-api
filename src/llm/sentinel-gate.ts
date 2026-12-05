import { NO_ANSWER_SENTINEL } from './prompt-builder.js';

/**
 * Holds back the first characters of a streamed answer until it is clear whether the model
 * started with the refusal sentinel (ADR-0005, layer 5). Once decided it passes text through, or
 * suppresses everything when the model declined. Pure state machine, no I/O.
 */
export class SentinelGate {
  private buffer = '';
  private decided = false;
  private declinedFlag = false;

  get declined(): boolean {
    return this.declinedFlag;
  }

  /** Returns the text that is safe to emit now (possibly empty). */
  push(text: string): string {
    if (this.declinedFlag) return '';
    if (this.decided) return text;
    this.buffer += text;
    const head = this.buffer.trimStart();
    if (head.length < NO_ANSWER_SENTINEL.length && NO_ANSWER_SENTINEL.startsWith(head)) return '';
    this.decided = true;
    if (head.startsWith(NO_ANSWER_SENTINEL)) {
      this.declinedFlag = true;
      this.buffer = '';
      return '';
    }
    const release = this.buffer;
    this.buffer = '';
    return release;
  }

  /** Call when the stream ends; releases a held prefix that turned out not to be the sentinel. */
  finish(): string {
    if (this.decided || this.declinedFlag) return '';
    this.decided = true;
    const release = this.buffer;
    this.buffer = '';
    return release;
  }
}
