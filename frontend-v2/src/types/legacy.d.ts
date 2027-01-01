declare module '@legacy/models.js' {
  export const SEATS: { living: number; shelter: number; sanitation: number };

  export interface BaseEvaluationBreakdown {
    solarFactor: number;
    powerFactor: number;
    equipFactor: number;
    solarKW: number;
    reactorKW: number;
    loadParts: {
      crew: number;
      living: number;
      greenhouse: number;
      sanitation: number;
      drill: number;
      heating: number;
      workshop: number;
    };
    siteRad: number;
    radMultiplier: number;
    shelterFactor: number;
    days: number;
    massParts: Record<string, number>;
  }

  export interface BaseEvaluation {
    modules: Record<string, number>;
    generationKW: number;
    loadKW: number;
    netKW: number;
    totalBattKWh: number;
    hoursToPowerLoss: number | null;
    radiationDoseMilliSv: number;
    survivalScore: number;
    massTonnes: number;
    capacities: { living: number; sanitation: number; shelter: number };
    breakdown: BaseEvaluationBreakdown;
  }

  export function evaluateBase(
    modules: Record<string, number>,
    opts?: {
      crew?: number;
      scenario?: string;
      secondScenario?: string;
      intensity?: number;
      secondIntensity?: number | null;
      durationH?: number;
      siteId?: string;
      siteRadMSvDay?: number | null;
      powerSave?: boolean;
    }
  ): BaseEvaluation;

  export function resourcesFor(r: {
    crew: number;
    durationDays: number;
    waterLPerPersonDay: number;
    oxygenKgPerPersonDay: number;
    foodKgPerPersonDay: number;
  }): {
    waterL: number;
    oxygenKg: number;
    foodKg: number;
    assumptions: string;
    reservePct: number;
  };
}

declare module '@legacy/base-store.js' {
  export interface SavedBasePos {
    x: number;
    z: number;
    ry?: number;
  }
  export interface SavedBaseExtra {
    key: string;
    type: string;
    x: number;
    z: number;
    ry?: number;
  }
  export interface SavedBase {
    savedAt: string;
    modules: { living: number; research: number; storage: number };
    extras: SavedBaseExtra[];
    links: Array<[string, string, string]>;
    pos: Record<string, SavedBasePos>;
  }
  export const BASE_STORAGE_KEY: string;
  export function readSavedBase(): SavedBase | null;
  export function writeSavedBase(rawBase: unknown): SavedBase | null;
  export function clearSavedBase(): void;
  export function mirrorBaseToWindow(base: SavedBase | null): void;
  export function removeCoreModuleAndReindex(type: string, removedKey: string): void;
}

declare module '@legacy/mars-models-3d.js' {
  import type * as THREE from 'three';
  export const CORE_RING_COLORS: Record<string, number>;
  export function createCoreModule3D(
    T: typeof THREE,
    type: string,
    opts?: { isPrimary?: boolean; ringColor?: number; castShadow?: boolean; powerMaterials?: THREE.Material[] | null }
  ): { group: THREE.Group; statusRingMat: THREE.MeshBasicMaterial };
  export function createExtraModule3D(
    T: typeof THREE,
    type: string,
    opts?: { castShadow?: boolean; powerMaterials?: THREE.Material[] | null }
  ): THREE.Group;
  export function createOrthogonalLink3D(
    T: typeof THREE,
    p1: { x: number; z: number },
    p2: { x: number; z: number },
    opts?: {
      kind?: string;
      corridorColor?: number;
      yOffset?: number;
      castShadow?: boolean;
      powerMaterials?: THREE.Material[] | null;
    }
  ): THREE.Group;
}

declare module '@legacy-assets/qyzyl-logo.png' {
  const src: string;
  export default src;
}

declare module '@legacy-assets/mars-top-right.jpg' {
  const src: string;
  export default src;
}

declare module '@legacy-assets/megt90n000cb.img?url' {
  const src: string;
  export default src;
}
