import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { solveIK } from '../src/render/ik';

describe('IK', () => {
  it('lleva la mano al objetivo con un brazo de dos huesos', () => {
    const root = new THREE.Group();
    const upper = new THREE.Group(), lower = new THREE.Group();
    upper.position.set(0, 1.5, 0);
    lower.position.set(0, -0.3, 0);
    root.add(upper); upper.add(lower);
    const tip = () => lower.localToWorld(new THREE.Vector3(0, -0.3, 0));
    const target = new THREE.Vector3(0.3, 1.2, 0.25); // alcanzable (distancia < 0.6)
    const err = solveIK([upper, lower], tip, target);
    expect(err).toBeLessThan(0.01);
  });
  it('si el objetivo está lejos, estira el brazo hacia él', () => {
    const root = new THREE.Group(), upper = new THREE.Group(), lower = new THREE.Group();
    lower.position.set(0, -0.3, 0); root.add(upper); upper.add(lower);
    const tip = () => lower.localToWorld(new THREE.Vector3(0, -0.3, 0));
    solveIK([upper, lower], tip, new THREE.Vector3(5, 0, 0));
    expect(tip().x).toBeGreaterThan(0.55);
  });
});
