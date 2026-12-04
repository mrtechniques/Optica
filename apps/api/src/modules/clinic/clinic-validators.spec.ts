import {
  isValidOpticalAdd,
  isValidOpticalAxis,
  isValidOpticalCylinder,
  isValidOpticalSphere,
} from '@optica/validators';

describe('Clinic Optical Validators', () => {
  it('validates sphere range [-30, +30]', () => {
    expect(isValidOpticalSphere(-2.5)).toBe(true);
    expect(isValidOpticalSphere(0)).toBe(true);
    expect(isValidOpticalSphere(30)).toBe(true);
    expect(isValidOpticalSphere(-31)).toBe(false);
    expect(isValidOpticalSphere(30.25)).toBe(false);
  });

  it('validates cylinder range [-12, +12]', () => {
    expect(isValidOpticalCylinder(-1.75)).toBe(true);
    expect(isValidOpticalCylinder(12)).toBe(true);
    expect(isValidOpticalCylinder(-12.5)).toBe(false);
  });

  it('validates axis integer range [1, 180]', () => {
    expect(isValidOpticalAxis(1)).toBe(true);
    expect(isValidOpticalAxis(90)).toBe(true);
    expect(isValidOpticalAxis(180)).toBe(true);
    expect(isValidOpticalAxis(0)).toBe(false);
    expect(isValidOpticalAxis(181)).toBe(false);
    expect(isValidOpticalAxis(90.5)).toBe(false);
  });

  it('validates addition range [0, +5]', () => {
    expect(isValidOpticalAdd(2.25)).toBe(true);
    expect(isValidOpticalAdd(0)).toBe(true);
    expect(isValidOpticalAdd(-0.25)).toBe(false);
    expect(isValidOpticalAdd(5.5)).toBe(false);
  });
});
