/** Size of the pictures: wide, or upright for a phone that is held that way. Settled anew for every round. */
export const picture = { width: 1600, height: 900, tall: false };

export function shape() {
  const tall = window.innerHeight > window.innerWidth;
  Object.assign(picture, tall ? { width: 1200, height: 1600, tall } : { width: 1600, height: 900, tall });
}
