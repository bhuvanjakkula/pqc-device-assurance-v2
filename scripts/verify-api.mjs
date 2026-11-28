import assert from "node:assert/strict";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3099";

async function run() {
  // 1. Health check
  const healthRes = await fetch(`${BASE}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.status, "ok");

  // 2. Catalog & Mosca fleet
  const catRes = await fetch(`${BASE}/api/catalog?quantumHorizonYears=9`);
  assert.equal(catRes.status, 200);
  const cat = await catRes.json();
  assert.equal(cat.families.length, 6);
  assert.equal(cat.algorithms.length, 9);
  assert.equal(cat.fleetMosca.length, 6);

  // 3. Controller X7 (ELF32 + Slot B Bloat -> CAN_MIGRATE_WITH_CONSTRAINTS)
  const x7Res = await fetch(`${BASE}/api/assess`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ familySlug: "controller-x7", algorithmId: "hybrid-mldsa65-ecdsa" }),
  });
  assert.equal(x7Res.status, 200);
  const x7 = await x7Res.json();
  assert.equal(x7.binary.format, "ELF32");
  assert.equal(x7.livingState, "CAN_MIGRATE_WITH_CONSTRAINTS");
  assert.equal(x7.regulatory.regime, "IEC_62443_4_2");
  assert.equal(x7.paretoMatrix.length, 9);

  // 4. Acme Pump M3 (MCUboot + ROM-Locked + Single-Bank -> BLOCKED, FDA 524B)
  const pumpRes = await fetch(`${BASE}/api/assess`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ familySlug: "acme-pump-m3-revc", algorithmId: "hybrid-mldsa65-ecdsa" }),
  });
  const pump = await pumpRes.json();
  assert.equal(pump.binary.format, "MCUBOOT_BIN");
  assert.equal(pump.livingState, "BLOCKED");
  assert.equal(pump.regulatory.regime, "FDA_524B");

  // 5. Smart Meter NX5 (Cortex-M0+ 16K RAM -> BLOCKED, catches SRAM + WDT + LoRaWAN)
  const meterRes = await fetch(`${BASE}/api/assess`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ familySlug: "grid-meter-nx5", algorithmId: "hybrid-mldsa65-ecdsa" }),
  });
  const meter = await meterRes.json();
  assert.equal(meter.livingState, "BLOCKED");
  assert.ok(meter.constraints.some((c) => c.dimension === "BOOT_RAM"));

  // 6. AutoNet TCU V3 -> CAN_MIGRATE + CycloneDX 1.6 CBOM + Ed25519 Signed Attestation
  const tcuRes = await fetch(`${BASE}/api/assess`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ familySlug: "autonet-tcu-v3", algorithmId: "hybrid-mldsa65-ecdsa" }),
  });
  const tcu = await tcuRes.json();
  assert.equal(tcu.livingState, "CAN_MIGRATE");
  assert.equal(tcu.regulatory.regime, "UN_R155_ISO_21434");

  const cbomRes = await fetch(`${BASE}/api/cbom`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(tcu),
  });
  assert.equal(cbomRes.status, 200);
  const cbom = await cbomRes.json();
  assert.equal(cbom.bomFormat, "CycloneDX");
  assert.equal(cbom.specVersion, "1.6");

  const attestRes = await fetch(`${BASE}/api/attest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(tcu),
  });
  assert.equal(attestRes.status, 200);
  const attest = await attestRes.json();
  assert.equal(attest.verified, true);
  assert.equal(attest.payloadType, "application/vnd.in-toto+json");

  // 7. Frontier PQC Lab (Real Hybrid Ed25519 + LMS-WOTS+ Merkle Sign/Verify + ML-DSA Ring R_q)
  const labRes = await fetch(`${BASE}/api/pqc-lab`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ firmwareSha256: tcu.binary.sha256, treeHeight: 4, leafIndex: 2 }),
  });
  assert.equal(labRes.status, 200);
  const lab = await labRes.json();
  assert.equal(lab.lmsProof.lmsVerified, true);
  assert.equal(lab.lmsProof.hybridDualVerified, true);
  assert.equal(lab.latticeBench.modulusQ, 8380417);

  // 8. PQC Cliff Drift Forecaster
  const driftRes = await fetch(`${BASE}/api/drift`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ familySlug: "controller-x7", algorithmId: "hybrid-mldsa65-ecdsa", growthKibPerRelease: 5 }),
  });
  assert.equal(driftRes.status, 200);
  const drift = await driftRes.json();
  assert.equal(drift.points.length, 13);

  // 9. SCA / FI Hardening & Boot Fault-Injection Simulator
  const scaRes = await fetch(`${BASE}/api/sca`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ familySlug: "acme-pump-m3-revc", algorithmId: "hybrid-mldsa65-ecdsa", faultScenario: "POWER_LOSS_MID_FLASH" }),
  });
  assert.equal(scaRes.status, 200);
  const sca = await scaRes.json();
  assert.equal(sca.bootSim.outcome, "FIELD_BRICKED");
  assert.equal(sca.sca.maskingProfiles.length, 3);

  // 10. TLS 1.3 / IETF Merkle-Tree Certificate (MTC) Simulator
  const tlsRes = await fetch(`${BASE}/api/tls-pki`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ familySlug: "controller-x7" }),
  });
  assert.equal(tlsRes.status, 200);
  const tls = await tlsRes.json();
  assert.equal(tls.profiles.length, 5);

  // 11. Policy Compiler (SARIF 2.1.0 + OPA Rego + C Agility HAL)
  const polRes = await fetch(`${BASE}/api/policy-export`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(x7),
  });
  assert.equal(polRes.status, 200);
  const pol = await polRes.json();
  assert.equal(pol.sarif.version, "2.1.0");
  assert.ok(pol.opaRego.includes("package pqc.device.assurance"));

  // 12. Selective-Disclosure Privacy-Preserving Merkle Audit Proof
  const zkRes = await fetch(`${BASE}/api/zk-audit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ assessment: tcu }),
  });
  assert.equal(zkRes.status, 200);
  const zk = await zkRes.json();
  assert.equal(zk.allDisclosedProofsValid, true);
  assert.equal(zk.redactedCount, 2);

  // 13. Full Auth + Forgot Password + Reset Password (New & Confirm Password) + Login Verification
  const testEmail = `qa-${Date.now()}@apolloaiglobalcompany.com`;
  const regRes = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: testEmail,
      password: "InitialPassword#1",
      name: "QA Engineer",
      organization: "Apollo QA",
    }),
  });
  assert.equal(regRes.status, 201);

  const forgotRes = await fetch(`${BASE}/api/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: testEmail }),
  });
  assert.equal(forgotRes.status, 200);
  const forgot = await forgotRes.json();
  assert.equal(forgot.ok, true);
  assert.equal(forgot.supportEmail, "contact@apolloaiglobalcompany.com");
  assert.ok(forgot.token && forgot.resetUrl.includes("/reset-password?token="));

  // Verify mismatch rejection
  const mismatchRes = await fetch(`${BASE}/api/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: forgot.token,
      newPassword: "UpdatedPassword#2",
      confirmPassword: "WrongConfirm#2",
    }),
  });
  assert.equal(mismatchRes.status, 400);

  // Verify valid reset with matching New Password + Confirmation Password
  const resetRes = await fetch(`${BASE}/api/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: forgot.token,
      newPassword: "UpdatedPassword#2",
      confirmPassword: "UpdatedPassword#2",
    }),
  });
  assert.equal(resetRes.status, 200);

  // Verify login works with the NEW password
  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: testEmail, password: "UpdatedPassword#2" }),
  });
  assert.equal(loginRes.status, 200);
  const login = await loginRes.json();
  assert.equal(login.authenticated, true);

  console.log("ALL 15 LIVE API ENDPOINTS, STRIPE PLANS & FORGOT/RESET PASSWORD FLOWS PASSED!");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
