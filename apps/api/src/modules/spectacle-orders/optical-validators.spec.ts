import { isValidFittingHeight, isValidPdValue } from '@optica/validators';

describe('Spectacle Order Optical Validators', () => {
  it('validates PD values between 20 and 85 mm', () => {
    expect(isValidPdValue(62)).toBe(true);
    expect(isValidPdValue(31.5)).toBe(true);
    expect(isValidPdValue(15)).toBe(false);
    expect(isValidPdValue(90)).toBe(false);
  });

  it('validates fitting height between 8 and 45 mm', () => {
    expect(isValidFittingHeight(18)).toBe(true);
    expect(isValidFittingHeight(8)).toBe(true);
    expect(isValidFittingHeight(5)).toBe(false);
    expect(isValidFittingHeight(50)).toBe(false);
  });
});
