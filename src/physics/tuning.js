// Aetheria — physics tuning values in one place so the balance simulator can
// experiment with them and tests can assert the configured defaults.

export const TUNING = {
  // Damage from landing: per wheel, when vertical impact speed exceeds threshold.
  landingImpactThreshold: 6,
  landingDamageScale: 5,
  // Chassis hull corner crash thresholds (driver head uses its own values).
  hullCrashThreshold: 7,
  hullCrashScale: 7.5,
  driverThreshold: 4.2,
  driverScale: 17,
  driverGrindPerSecond: 13,
  // Hull spring / damping (per kg of vehicle mass).
  hullStiffnessPerMass: 900,
  // Self-righting assist (arcade stabilizer).
  angularStabilizerGround: 16,
  angularStabilizerAir: 2.4,
  angularDampingGround: 5.5,
  angularDampingAir: 1.3,
  maxAngularVelocity: 7,
  // Traction force height above COM (lower = wheelies, higher = planted).
  tractionHeightOffset: 0.12,
  // Creatures slow the car by up to this fraction when not ramming.
  creatureSlowFactor: 0.35,
};

export default TUNING;
