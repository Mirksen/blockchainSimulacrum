// Free play has no mission coach. When the next thing to do is a field or a switch, which
// cannot be filled like a button, the scene puts the same ring around it.
export const pointAt = (target, when) => (when ? { target } : null);
