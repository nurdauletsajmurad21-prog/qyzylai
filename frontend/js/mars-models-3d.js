// Единые детализированные 3D-модели модулей и ортогональных соединений (90° со скруглениями)
// для «Проектирования базы» (habitat.js), Дашборда и «Стресс-тестирования» (stress-test.js).

export const CORE_RING_COLORS = {
  living: 0xe6e0d4,
  research: 0x43b991,
  storage: 0x6cb6cf,
  corridor: 0x7d8991
};

function applyShadow(group, castShadow) {
  if (!castShadow) return;
  group.traverse(obj => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
}

/**
 * Создаёт детализированный базовый модуль (living / research / storage) 1-в-1 как в конструкторе.
 */
export function createCoreModule3D(T, type, {
  isPrimary = false,
  ringColor = CORE_RING_COLORS[type] || 0x94a3b8,
  castShadow = true,
  powerMaterials = null
} = {}) {
  const g = new T.Group();
  const ringR = isPrimary ? 2.75 : 2.3;
  const domeRadius = isPrimary ? 2.35 : 1.95;

  // Общая массивная фундаментная платформа
  const ring = new T.Mesh(
    new T.CylinderGeometry(ringR, ringR + 0.22, 0.5, 32),
    new T.MeshStandardMaterial({ color: 0x25313a, metalness: 0.72, roughness: 0.42 })
  );
  ring.position.y = 0.25;
  g.add(ring);

  if (type === 'living') {
    const shell = new T.Mesh(
      new T.SphereGeometry(domeRadius, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2),
      new T.MeshStandardMaterial({ color: 0xd9cfc3, roughness: 0.72, metalness: 0.08 })
    );
    shell.position.y = 0.5;
    g.add(shell);

    const skirt = new T.Mesh(
      new T.CylinderGeometry(domeRadius + 0.02, domeRadius + 0.08, 0.55, 32),
      new T.MeshStandardMaterial({ color: 0x9b8e7f, roughness: 0.8, metalness: 0.12 })
    );
    skirt.position.y = 0.77;
    g.add(skirt);

    const ribMat = new T.MeshStandardMaterial({ color: 0x475569, metalness: 0.78, roughness: 0.35 });
    for (let r = 0; r < 3; r++) {
      const rib = new T.Mesh(new T.TorusGeometry(domeRadius + 0.015, 0.055, 8, 32, Math.PI), ribMat);
      rib.position.y = 0.5;
      rib.rotation.y = (r * Math.PI) / 3;
      g.add(rib);
    }

    const winFrameMat = new T.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.3 });
    const winGlassMat = new T.MeshStandardMaterial({ color: 0xffd599, emissive: 0xffb347, emissiveIntensity: 0.85, roughness: 0.2 });
    if (powerMaterials) powerMaterials.push(winGlassMat);

    const winCount = 6;
    for (let w = 0; w < winCount; w++) {
      const ang = (w / winCount) * Math.PI * 2 + 0.35;
      const wx = Math.cos(ang) * (domeRadius - 0.12);
      const wz = Math.sin(ang) * (domeRadius - 0.12);
      const wf = new T.Mesh(new T.CylinderGeometry(0.28, 0.28, 0.12, 16), winFrameMat);
      wf.position.set(wx, 1.18, wz);
      wf.lookAt(wx * 2, 1.18, wz * 2);
      wf.rotateX(Math.PI / 2);
      g.add(wf);
      const wg = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 0.14, 16), winGlassMat);
      wg.position.set(wx, 1.18, wz);
      wg.lookAt(wx * 2, 1.18, wz * 2);
      wg.rotateX(Math.PI / 2);
      g.add(wg);
    }

    const cap = new T.Mesh(
      new T.CylinderGeometry(0.42, 0.56, 0.28, 16),
      new T.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.35 })
    );
    cap.position.y = 0.5 + domeRadius - 0.05;
    g.add(cap);
    const mast = new T.Mesh(new T.CylinderGeometry(0.035, 0.05, 1.15, 8), ribMat);
    mast.position.set(0.18, 0.5 + domeRadius + 0.55, 0);
    g.add(mast);
    const beaconMat = new T.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.2 });
    const beacon = new T.Mesh(new T.SphereGeometry(0.08, 10, 10), beaconMat);
    beacon.position.set(0.18, 0.5 + domeRadius + 1.12, 0);
    g.add(beacon);
  } else if (type === 'research') {
    const labBase = new T.Mesh(
      new T.CylinderGeometry(domeRadius + 0.05, domeRadius + 0.1, 0.72, 24),
      new T.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.38, metalness: 0.35 })
    );
    labBase.position.y = 0.86;
    g.add(labBase);

    const coreMat = new T.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x14b8a6, emissiveIntensity: 0.65, roughness: 0.25 });
    if (powerMaterials) powerMaterials.push(coreMat);
    const innerCore = new T.Mesh(new T.CylinderGeometry(0.58, 0.72, 0.95, 12), coreMat);
    innerCore.position.y = 1.35;
    g.add(innerCore);

    const glass = new T.Mesh(
      new T.SphereGeometry(domeRadius * 0.96, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      new T.MeshStandardMaterial({ color: 0x5eead4, roughness: 0.12, metalness: 0.18, transparent: true, opacity: 0.42, emissive: 0x0f766e, emissiveIntensity: 0.25 })
    );
    glass.position.y = 1.15;
    g.add(glass);

    const cage = new T.Mesh(
      new T.SphereGeometry(domeRadius * 0.97, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new T.MeshBasicMaterial({ color: 0x99f6e4, wireframe: true, transparent: true, opacity: 0.55 })
    );
    cage.position.y = 1.15;
    g.add(cage);

    const dishPole = new T.Mesh(new T.CylinderGeometry(0.06, 0.08, 1.35, 8), new T.MeshStandardMaterial({ color: 0x475569, metalness: 0.7 }));
    dishPole.position.set(domeRadius * 0.78, 1.75, 0.25);
    g.add(dishPole);
    const dish = new T.Mesh(
      new T.SphereGeometry(0.45, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.42),
      new T.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.5, side: T.DoubleSide })
    );
    dish.position.set(domeRadius * 0.78, 2.42, 0.25);
    dish.rotation.x = Math.PI * 0.72;
    dish.rotation.z = -0.35;
    g.add(dish);
  } else {
    // Склад (восьмиугольный бронированный бункер с боковыми резервуарами)
    const bunker = new T.Mesh(
      new T.CylinderGeometry(domeRadius * 0.92, domeRadius * 1.02, 1.55, 8),
      new T.MeshStandardMaterial({ color: 0x475569, roughness: 0.58, metalness: 0.62 })
    );
    bunker.position.y = 1.28;
    bunker.rotation.y = Math.PI / 8;
    g.add(bunker);

    const roof = new T.Mesh(
      new T.CylinderGeometry(domeRadius * 0.62, domeRadius * 0.95, 0.55, 8),
      new T.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.7 })
    );
    roof.position.y = 2.32;
    roof.rotation.y = Math.PI / 8;
    g.add(roof);

    const band = new T.Mesh(
      new T.CylinderGeometry(domeRadius * 0.96, domeRadius * 0.97, 0.16, 8),
      new T.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.25, roughness: 0.4 })
    );
    band.position.y = 1.85;
    band.rotation.y = Math.PI / 8;
    g.add(band);

    const tankMat = new T.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.78 });
    [-1, 1].forEach(side => {
      const tank = new T.Mesh(new T.CylinderGeometry(0.42, 0.42, 1.35, 16), tankMat);
      tank.position.set(side * (domeRadius * 0.92), 1.15, 0);
      g.add(tank);
      const cap = new T.Mesh(new T.SphereGeometry(0.42, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), tankMat);
      cap.position.set(side * (domeRadius * 0.92), 1.82, 0);
      g.add(cap);
    });
  }

  const statusRingMat = new T.MeshBasicMaterial({ color: ringColor });
  const strip = new T.Mesh(new T.TorusGeometry(ringR - 0.12, 0.065, 10, 36), statusRingMat);
  strip.rotation.x = Math.PI / 2;
  strip.position.y = 0.52;
  g.add(strip);

  applyShadow(g, castShadow);
  return { group: g, statusRingMat };
}

/**
 * Создаёт детализированный инженерный модуль (extras) 1-в-1 как в конструкторе.
 */
export function createExtraModule3D(T, type, { castShadow = true, powerMaterials = null } = {}) {
  const g = new T.Group();
  const metal = (c = 0x334155, r = 0.4, m = 0.7) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const glow = (c, i = 0.45) => new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i, roughness: 0.3, metalness: 0.2 });
  const baseMat = metal(0x1f2b35, 0.5, 0.65);

  if (type === 'solar_field') {
    [-1.1, 1.1].forEach(ox => {
      const post = new T.Mesh(new T.CylinderGeometry(0.12, 0.16, 1.0, 8), metal(0x64748b));
      post.position.set(ox, 0.5, 0); g.add(post);
      const frame = new T.Mesh(new T.BoxGeometry(1.9, 0.08, 2.6), metal(0x0f172a));
      frame.position.set(ox, 1.05, 0); frame.rotation.x = 0.35; g.add(frame);
      const cellMat = glow(0x0ea5e9, 0.28);
      if (powerMaterials) powerMaterials.push(cellMat);
      const cells = new T.Mesh(new T.BoxGeometry(1.75, 0.09, 2.45), cellMat);
      cells.position.set(ox, 1.07, 0); cells.rotation.x = 0.35; g.add(cells);
    });
  } else if (type === 'kilopower') {
    const pad = new T.Mesh(new T.CylinderGeometry(1.25, 1.45, 0.35, 16), baseMat);
    pad.position.y = 0.18; g.add(pad);
    const coreMat = glow(0xf59e0b, 0.5);
    if (powerMaterials) powerMaterials.push(coreMat);
    const core = new T.Mesh(new T.CylinderGeometry(0.45, 0.55, 1.6, 12), coreMat);
    core.position.y = 1.15; g.add(core);
    const col = new T.Mesh(new T.CylinderGeometry(0.22, 0.28, 1.4, 10), metal(0x94a3b8));
    col.position.y = 2.6; g.add(col);
    const umbrella = new T.Mesh(new T.ConeGeometry(1.85, 0.35, 16), metal(0xe2e8f0, 0.35, 0.5));
    umbrella.position.y = 3.35; g.add(umbrella);
    const tip = new T.Mesh(new T.SphereGeometry(0.16, 10, 10), glow(0xfbbf24, 0.8));
    tip.position.y = 3.6; g.add(tip);
  } else if (type === 'battery') {
    const plinth = new T.Mesh(new T.BoxGeometry(3.2, 0.25, 1.8), baseMat);
    plinth.position.y = 0.13; g.add(plinth);
    [-1.05, -0.35, 0.35, 1.05].forEach(bx => {
      const cell = new T.Mesh(new T.BoxGeometry(0.55, 1.4, 1.25), metal(0x27323f));
      cell.position.set(bx, 0.95, 0); g.add(cell);
      const barMat = glow(0xeab308, 0.7);
      if (powerMaterials) powerMaterials.push(barMat);
      const bar = new T.Mesh(new T.BoxGeometry(0.38, 0.18, 1.3), barMat);
      bar.position.set(bx, 1.35, 0); g.add(bar);
    });
  } else if (type === 'radiator') {
    const rail = new T.Mesh(new T.BoxGeometry(3.6, 0.25, 0.7), baseMat);
    rail.position.y = 0.13; g.add(rail);
    [-1.3, -0.43, 0.43, 1.3].forEach(fx => {
      const fin = new T.Mesh(new T.BoxGeometry(0.08, 2.7, 1.5), metal(0xcbd5e1, 0.3, 0.8));
      fin.position.set(fx, 1.6, 0); g.add(fin);
    });
    const pipe = new T.Mesh(new T.CylinderGeometry(0.1, 0.1, 3.6, 10), glow(0x38bdf8, 0.3));
    pipe.rotation.z = Math.PI / 2; pipe.position.y = 0.55; g.add(pipe);
  } else if (type === 'greenhouse') {
    const rim = new T.Mesh(new T.CylinderGeometry(2.1, 2.3, 0.35, 24), baseMat);
    rim.position.y = 0.18; g.add(rim);
    const beds = new T.Mesh(new T.CylinderGeometry(1.75, 1.75, 0.18, 20), new T.MeshStandardMaterial({ color: 0x14532d, roughness: 0.9 }));
    beds.position.y = 0.38; g.add(beds);
    const glass = new T.Mesh(
      new T.SphereGeometry(1.9, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      new T.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.18, transparent: true, opacity: 0.45, roughness: 0.15 })
    );
    glass.position.y = 0.35; g.add(glass);
    [0, Math.PI / 2].forEach(ry => {
      const arch = new T.Mesh(new T.TorusGeometry(1.92, 0.06, 8, 24, Math.PI), metal(0x94a3b8));
      arch.position.y = 0.35; arch.rotation.y = ry; g.add(arch);
    });
  } else if (type === 'regolith') {
    const plat = new T.Mesh(new T.BoxGeometry(3.2, 0.3, 2.4), baseMat);
    plat.position.y = 0.15; g.add(plat);
    const hopper = new T.Mesh(new T.CylinderGeometry(0.95, 0.55, 1.7, 6), metal(0xd97706, 0.65, 0.35));
    hopper.position.set(-0.6, 1.15, 0); g.add(hopper);
    const chute = new T.Mesh(new T.BoxGeometry(1.6, 0.3, 0.7), metal(0x78716c));
    chute.position.set(0.65, 0.95, 0); chute.rotation.z = -0.35; g.add(chute);
    const silo = new T.Mesh(new T.CylinderGeometry(0.55, 0.55, 2.1, 12), metal(0xe2e8f0));
    silo.position.set(1.1, 1.2, 0.4); g.add(silo);
  } else if (type === 'sabatier') {
    const plat = new T.Mesh(new T.BoxGeometry(3.5, 0.28, 2.3), baseMat);
    plat.position.y = 0.14; g.add(plat);
    const reactor = new T.Mesh(new T.CylinderGeometry(0.55, 0.55, 2.2, 14), glow(0xf97316, 0.22));
    reactor.position.set(0, 1.38, 0); g.add(reactor);
    [-1.15, 1.15].forEach((tx, idx) => {
      const tank = new T.Mesh(new T.SphereGeometry(0.68, 16, 14), metal(idx ? 0x38bdf8 : 0xe2e8f0, 0.25, 0.6));
      tank.position.set(tx, 0.96, 0); g.add(tank);
    });
  } else if (type === 'drill') {
    const pad = new T.Mesh(new T.CylinderGeometry(1.4, 1.6, 0.25, 6), baseMat);
    pad.position.y = 0.13; g.add(pad);
    [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].forEach(a => {
      const leg = new T.Mesh(new T.CylinderGeometry(0.08, 0.1, 3.3, 6), metal(0x94a3b8));
      leg.position.set(Math.cos(a) * 0.6, 1.65, Math.sin(a) * 0.6);
      leg.rotation.z = Math.cos(a) * 0.25; leg.rotation.x = -Math.sin(a) * 0.25; g.add(leg);
    });
    const auger = new T.Mesh(new T.CylinderGeometry(0.16, 0.06, 3.2, 8), glow(0xf59e0b, 0.25));
    auger.position.y = 1.6; g.add(auger);
  } else if (type === 'garage') {
    const bay = new T.Mesh(new T.CylinderGeometry(1.8, 1.8, 3.2, 18, 1, false, 0, Math.PI), metal(0x475569, 0.55, 0.5));
    bay.rotation.z = Math.PI / 2; bay.rotation.y = Math.PI / 2; bay.position.y = 0.05; g.add(bay);
    const floor = new T.Mesh(new T.BoxGeometry(3.4, 0.16, 3.6), baseMat);
    floor.position.y = 0.08; g.add(floor);
    const door = new T.Mesh(new T.BoxGeometry(2.4, 1.35, 0.1), new T.MeshBasicMaterial({ color: 0x050a0f }));
    door.position.set(0, 0.72, 1.56); g.add(door);
    const beaconMat = glow(0x38bdf8, 0.7);
    if (powerMaterials) powerMaterials.push(beaconMat);
    const beacon = new T.Mesh(new T.BoxGeometry(1.6, 0.14, 0.14), beaconMat);
    beacon.position.set(0, 1.52, 1.62); g.add(beacon);
  } else if (type === 'charger') {
    const pad = new T.Mesh(new T.CylinderGeometry(1.6, 1.75, 0.18, 20), baseMat);
    pad.position.y = 0.09; g.add(pad);
    const coilMat = glow(0x38bdf8, 0.8);
    if (powerMaterials) powerMaterials.push(coilMat);
    const coil = new T.Mesh(new T.TorusGeometry(0.95, 0.08, 8, 24), coilMat);
    coil.rotation.x = Math.PI / 2; coil.position.y = 0.2; g.add(coil);
    const post = new T.Mesh(new T.BoxGeometry(0.28, 1.4, 0.28), metal(0x94a3b8));
    post.position.set(-1.1, 0.7, -0.8); g.add(post);
  } else if (type === 'droneport') {
    const pad = new T.Mesh(new T.CylinderGeometry(2.0, 2.2, 0.22, 8), baseMat);
    pad.position.y = 0.11; g.add(pad);
    const ringMat = glow(0xa855f7, 0.85);
    if (powerMaterials) powerMaterials.push(ringMat);
    const ring = new T.Mesh(new T.TorusGeometry(1.35, 0.09, 8, 24), ringMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.24; g.add(ring);
    [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach(a => {
      const lamp = new T.Mesh(new T.SphereGeometry(0.12, 8, 8), glow(0xd8b4fe, 0.9));
      lamp.position.set(Math.cos(a) * 1.7, 0.3, Math.sin(a) * 1.7); g.add(lamp);
    });
  } else if (type === 'junction') {
    const hub = new T.Mesh(new T.CylinderGeometry(1.15, 1.25, 1.35, 8), metal(0x64748b, 0.45, 0.6));
    hub.position.y = 0.68; g.add(hub);
    const cap = new T.Mesh(new T.CylinderGeometry(0.75, 1.15, 0.35, 8), metal(0x94a3b8));
    cap.position.y = 1.52; g.add(cap);
    [0, Math.PI / 2].forEach(ry => {
      const arm = new T.Mesh(new T.CylinderGeometry(0.5, 0.5, 3.2, 14), metal(0x7d8991));
      arm.rotation.z = Math.PI / 2; arm.rotation.y = ry; arm.position.y = 0.72; g.add(arm);
    });
  } else if (type === 'shelter') {
    const shell = new T.Mesh(new T.CylinderGeometry(1.85, 2.15, 1.5, 6), metal(0x3f3f46, 0.8, 0.3));
    shell.position.y = 0.75; g.add(shell);
    const stripe = new T.Mesh(new T.TorusGeometry(1.85, 0.08, 6, 6), glow(0xef4444, 0.8));
    stripe.rotation.x = Math.PI / 2; stripe.position.y = 1.0; g.add(stripe);
    const door = new T.Mesh(new T.BoxGeometry(0.95, 1.05, 0.25), metal(0x18181b));
    door.position.set(0, 0.55, 1.88); g.add(door);
  } else if (type === 'workshop') {
    const hall = new T.Mesh(new T.BoxGeometry(2.8, 1.7, 2.2), metal(0x334155, 0.5, 0.6));
    hall.position.y = 0.85; g.add(hall);
    const trim = new T.Mesh(new T.BoxGeometry(2.88, 0.18, 2.28), glow(0xfb923c, 0.5));
    trim.position.y = 1.52; g.add(trim);
    const vent = new T.Mesh(new T.CylinderGeometry(0.28, 0.28, 0.7, 10), metal(0x94a3b8));
    vent.position.set(0.85, 2.0, -0.5); g.add(vent);
  } else if (type === 'gym') {
    const plinth = new T.Mesh(new T.CylinderGeometry(2.0, 2.15, 0.35, 20), baseMat);
    plinth.position.y = 0.18; g.add(plinth);
    const dome = new T.Mesh(
      new T.SphereGeometry(1.85, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new T.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x0d9488, emissiveIntensity: 0.2, transparent: true, opacity: 0.78 })
    );
    dome.position.y = 0.35; g.add(dome);
    const ring = new T.Mesh(new T.TorusGeometry(1.88, 0.08, 8, 24), glow(0x5eead4, 0.65));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.45; g.add(ring);
  } else if (type === 'sanitation') {
    const skid = new T.Mesh(new T.BoxGeometry(2.8, 0.22, 1.8), baseMat);
    skid.position.y = 0.11; g.add(skid);
    [-0.75, 0.75].forEach(cx => {
      const cyl = new T.Mesh(new T.CylinderGeometry(0.55, 0.55, 2.0, 16), glow(0x06b6d4, 0.25));
      cyl.position.set(cx, 1.2, 0); g.add(cyl);
    });
    const pipe = new T.Mesh(new T.CylinderGeometry(0.12, 0.12, 1.5, 10), metal(0xe2e8f0));
    pipe.rotation.z = Math.PI / 2; pipe.position.y = 1.95; g.add(pipe);
  } else if (type === 'weather') {
    const baseW = new T.Mesh(new T.CylinderGeometry(0.6, 0.75, 0.28, 8), baseMat);
    baseW.position.y = 0.14; g.add(baseW);
    const mast = new T.Mesh(new T.CylinderGeometry(0.08, 0.12, 3.6, 8), metal(0xcbd5e1));
    mast.position.y = 1.9; g.add(mast);
    const arm = new T.Mesh(new T.BoxGeometry(1.4, 0.08, 0.08), metal(0xe2e8f0));
    arm.position.y = 2.9; g.add(arm);
    const beacon = new T.Mesh(new T.SphereGeometry(0.16, 10, 10), glow(0x38bdf8, 0.9));
    beacon.position.y = 3.8; g.add(beacon);
  } else if (type === 'blast_wall') {
    const wall = new T.Mesh(new T.BoxGeometry(5.2, 2.2, 0.95), metal(0x78716c, 0.9, 0.1));
    wall.position.y = 1.1; g.add(wall);
    [-1.8, 0, 1.8].forEach(bx => {
      const rib = new T.Mesh(new T.BoxGeometry(0.35, 1.8, 1.5), metal(0x57534e, 0.9, 0.1));
      rib.position.set(bx, 0.9, 0); g.add(rib);
    });
  } else if (type === 'telescope') {
    const pier = new T.Mesh(new T.CylinderGeometry(1.25, 1.35, 1.2, 16), baseMat);
    pier.position.y = 0.6; g.add(pier);
    const dome = new T.Mesh(new T.SphereGeometry(1.28, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), metal(0xe2e8f0, 0.25, 0.35));
    dome.position.y = 1.2; g.add(dome);
    const tube = new T.Mesh(new T.CylinderGeometry(0.22, 0.26, 1.5, 12), metal(0x334155));
    tube.rotation.x = Math.PI / 4; tube.position.set(0, 2.05, 0.85); g.add(tube);
  } else {
    const fallback = new T.Mesh(new T.BoxGeometry(2.0, 1.3, 1.6), metal(0x64748b));
    fallback.position.y = 0.65; g.add(fallback);
  }

  applyShadow(g, castShadow);
  return g;
}

/**
 * Создаёт ортогональное соединение (под 90° со скруглённым поворотом)
 * для коридора (с шлюзовыми стыковочными узлами), электрокабеля или водопровода.
 */
export function createOrthogonalLink3D(T, p1, p2, {
  kind = 'corridor',
  corridorColor = CORE_RING_COLORS.corridor,
  castShadow = true,
  powerMaterials = null
} = {}) {
  const g = new T.Group();
  const isLine = kind === 'power' || kind === 'water';
  const mat = kind === 'power'
    ? new T.MeshStandardMaterial({ color: 0xeab308, emissive: 0xfacc15, emissiveIntensity: 0.65, roughness: 0.35 })
    : kind === 'water'
      ? new T.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x22d3ee, emissiveIntensity: 0.55, roughness: 0.3 })
      : new T.MeshStandardMaterial({ color: corridorColor, metalness: 0.45, roughness: 0.45 });

  if (kind === 'power' && powerMaterials) powerMaterials.push(mat);

  const y = kind === 'power' ? 0.14 : kind === 'water' ? 0.24 : 0.72;
  const lineRadius = kind === 'power' ? 0.08 : kind === 'water' ? 0.09 : 0.52;
  const radialSegs = isLine ? 10 : 14;
  const maxBend = isLine ? 1.1 : 2.2;
  const ax = p1.x, az = p1.z;
  const bx = p2.x, bz = p2.z;
  const cx = bx, cz = az;

  const d1 = Math.hypot(cx - ax, cz - az);
  const d2 = Math.hypot(bx - cx, bz - cz);
  const bendR = Math.min(maxBend, d1 * 0.4, d2 * 0.4);

  const addSeg = (x1, z1, x2, z2) => {
    const sdx = x2 - x1;
    const sdz = z2 - z1;
    const slen = Math.hypot(sdx, sdz);
    if (slen < 0.05) return;
    const seg = new T.Mesh(new T.CylinderGeometry(lineRadius, lineRadius, slen, radialSegs), mat);
    seg.rotation.z = Math.PI / 2;
    seg.rotation.y = -Math.atan2(sdz, sdx);
    seg.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    g.add(seg);
  };

  if (bendR > 0.15) {
    const ux1 = (cx - ax) / d1, uz1 = (cz - az) / d1;
    const ux2 = (bx - cx) / d2, uz2 = (bz - cz) / d2;
    const b1x = cx - ux1 * bendR, b1z = cz - uz1 * bendR;
    const b2x = cx + ux2 * bendR, b2z = cz + uz2 * bendR;

    addSeg(ax, az, b1x, b1z);
    addSeg(b2x, b2z, bx, bz);

    const curve = new T.QuadraticBezierCurve3(
      new T.Vector3(b1x, y, b1z),
      new T.Vector3(cx, y, cz),
      new T.Vector3(b2x, y, b2z)
    );
    const arc = new T.Mesh(new T.TubeGeometry(curve, 16, lineRadius, radialSegs, false), mat);
    g.add(arc);
  } else {
    addSeg(ax, az, bx, bz);
  }

  // Автоматические шлюзовые стыковочные узлы на концах коридоров
  if (kind === 'corridor') {
    const dockMat = new T.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.38 });
    const dockTrimMat = new T.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.65, roughness: 0.3 });
    const addDock = (ex, ez, tx, tz, offset = 1.92) => {
      const dx = tx - ex;
      const dz = tz - ez;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) return;
      const ux = dx / len;
      const uz = dz / len;
      const collar = new T.Mesh(new T.BoxGeometry(1.18, 1.18, 0.52), dockMat);
      collar.position.set(ex + ux * offset, y, ez + uz * offset);
      collar.rotation.y = Math.atan2(ux, uz);
      g.add(collar);
      const strip = new T.Mesh(new T.BoxGeometry(1.22, 0.1, 0.14), dockTrimMat);
      strip.position.set(ex + ux * (offset + 0.12), y + 0.62, ez + uz * (offset + 0.12));
      strip.rotation.y = Math.atan2(ux, uz);
      g.add(strip);
    };
    if (bendR > 0.15) {
      addDock(ax, az, cx, cz);
      addDock(bx, bz, cx, cz);
    } else {
      addDock(ax, az, bx, bz);
      addDock(bx, bz, ax, az);
    }
  }

  applyShadow(g, castShadow);
  return g;
}
