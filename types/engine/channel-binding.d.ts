// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import type { PidChannel } from './motion-system.js';
/**
 * Plot binding resolution (spec §7/§8): a plot binds to a channel and,
 * optionally, one of its derived scalars. `joint2` → measured value,
 * `joint2.setpoint` → target, `joint2.error` → setpoint − measured.
 */
export type ChannelField = 'measured' | 'setpoint' | 'error';
export interface ParsedBinding {
    channel: string;
    field: ChannelField;
}
export declare function parseBinding(bind: string): ParsedBinding;
/**
 * The scene's channel by a name an author wrote (a slide's joints, a widget's
 * bind, idle, a trajectory, a live vector's rows): own keys only, so a name
 * that every JavaScript object has (constructor, toString, __proto__, …) finds
 * nothing and warns like any misspelled name, instead of finding Object's
 * member.
 */
export declare function channelNamed<T>(channels: Record<string, T>, name: string): T | undefined;
export declare function readField(channel: PidChannel, field: ChannelField): number;
