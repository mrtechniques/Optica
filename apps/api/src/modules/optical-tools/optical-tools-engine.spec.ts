import { BadRequestException } from '@nestjs/common';
import {
  calculateNearAddition,
  calculatePdAndFrameGeometry,
  calculatePrismPrentice,
  calculateSphericalEquivalent,
  calculateVertexCompensation,
  transposePrescription,
} from './optical-math.util';

describe('Optical Math Engine (Module 18)', () => {
  describe('Spherical Equivalent', () => {
    it('computes SE = Sphere + Cylinder / 2 deterministically', () => {
      const res = calculateSphericalEquivalent(-2.0, -1.0);
      expect(res.isAssistanceOnly).toBe(true);
      expect(res.output.sphericalEquivalent).toBe('-2.50');
      expect(res.output.nearestQuarterStep).toBe('-2.50');
    });

    it('rounds to nearest 0.25 D step for odd half-diopter cylinders', () => {
      const res = calculateSphericalEquivalent(1.0, -0.75);
      expect(res.output.sphericalEquivalent).toBe('0.63');
      expect(res.output.nearestQuarterStep).toBe('0.75');
    });
  });

  describe('Cylinder Transposition', () => {
    it('transposes minus cylinder to plus cylinder and wraps axis at 180', () => {
      const res = transposePrescription(-1.0, -0.5, 180);
      expect(res.isAssistanceOnly).toBe(true);
      expect(res.transposed).toEqual({
        sphere: '-1.50',
        cylinder: '0.50',
        axis: 90,
      });
    });

    it('wraps axis 90 to 180 cleanly', () => {
      const res = transposePrescription(2.0, -1.25, 90);
      expect(res.transposed).toEqual({
        sphere: '0.75',
        cylinder: '1.25',
        axis: 180,
      });
    });

    it('rejects non-zero cylinder when axis is missing', () => {
      expect(() => transposePrescription(-1.0, -0.5)).toThrow(
        BadRequestException,
      );
    });
  });

  describe('Near Addition', () => {
    it('adds ADD power to distance sphere while preserving cylinder and axis', () => {
      const res = calculateNearAddition(-1.5, -0.75, 45, 2.25);
      expect(res.isAssistanceOnly).toBe(true);
      expect(res.near).toEqual({
        sphere: '0.75',
        cylinder: '-0.75',
        axis: 45,
      });
    });

    it('rejects negative ADD power', () => {
      expect(() => calculateNearAddition(0, 0, undefined, -1.0)).toThrow(
        BadRequestException,
      );
    });
  });

  describe('Vertex Distance Compensation', () => {
    it('compensates -10.00 D from 12 mm to 0 mm (contact lens plane) to -8.93 D', () => {
      const res = calculateVertexCompensation({
        sphere: -10.0,
        cylinder: 0,
        originalVertexMm: 12,
        targetVertexMm: 0,
      });
      expect(res.isAssistanceOnly).toBe(true);
      expect(res.isStrongPrescription).toBe(true);
      expect(res.output.sphereExact).toBe('-8.93');
      expect(res.output.sphereQuarterStep).toBe('-9.00');
    });

    it('rejects singular or non-positive denominator (1 - d * F1 <= 0)', () => {
      expect(() =>
        calculateVertexCompensation({
          sphere: 100.0,
          originalVertexMm: 20,
          targetVertexMm: 10,
        }),
      ).toThrow(BadRequestException);
    });
  });

  describe("Prentice's Rule Prism", () => {
    it('computes prism diopters and BI/BO/BU/BD directions for plus lens', () => {
      const res = calculatePrismPrentice({
        eye: 'OD',
        lensPower: 4.0,
        horizontalDecentrationMm: 5,
        verticalDecentrationMm: -2.5,
      });
      expect(res.isAssistanceOnly).toBe(true);
      expect(res.horizontal).toEqual({
        prismDiopters: '2.00',
        baseDirection: 'BI',
      });
      expect(res.vertical).toEqual({
        prismDiopters: '1.00',
        baseDirection: 'BD',
      });
    });

    it('computes BO for minus lens with nasal decentration', () => {
      const res = calculatePrismPrentice({
        eye: 'OS',
        lensPower: -6.0,
        horizontalDecentrationMm: 5,
      });
      expect(res.horizontal).toEqual({
        prismDiopters: '3.00',
        baseDirection: 'BO',
      });
    });
  });

  describe('PD & Frame Geometry', () => {
    it('computes Frame PD, decentration, and minimum blank size', () => {
      const res = calculatePdAndFrameGeometry({
        aMm: 52,
        dblMm: 18,
        monoPdRightMm: 31.5,
        monoPdLeftMm: 31.5,
        edMm: 56,
      });
      expect(res.isAssistanceOnly).toBe(true);
      expect(res.framePd).toBe('70.00');
      expect(res.halfFramePd).toBe('35.00');
      expect(res.od.horizontalDecentration).toBe('3.50');
      expect(res.minimumLensBlankSizeMm).toBe('63.00');
    });

    it('rejects when both monocular and binocular PD are missing', () => {
      expect(() =>
        calculatePdAndFrameGeometry({
          aMm: 52,
          dblMm: 18,
        }),
      ).toThrow(BadRequestException);
    });
  });
});
