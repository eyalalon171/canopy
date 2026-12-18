import { flyKeyLabel } from '../../shared/fly-key';

/** T7-59: *Fly*'s key as this machine names it, for the strips and the Fly button's title. */
export const FLY_KEY = flyKeyLabel(navigator.platform.startsWith('Mac'));
