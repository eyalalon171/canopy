/** The harness's single clock, in milliseconds with sub-ms precision. Hook arrivals and screen changes both use it. */
export function now(): number {
  return performance.timeOrigin + performance.now();
}
