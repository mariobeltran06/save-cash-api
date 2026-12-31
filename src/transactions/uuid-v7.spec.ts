import { uuidV7 } from './uuid-v7.js';

describe('uuidV7', () => {
  it('has the version, the variant and the time of RFC 9562', () => {
    // The example in appendix A.6 of the RFC.
    expect(uuidV7(0x017f22e279b0)).toMatch(
      /^017f22e2-79b0-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('is unique, and orders by time', () => {
    expect(uuidV7(1)).not.toBe(uuidV7(1));
    expect(uuidV7(255) < uuidV7(256)).toBe(true);
  });
});
