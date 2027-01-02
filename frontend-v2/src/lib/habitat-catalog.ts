import type { SavedBase } from '@legacy/base-store.js';
import type { Locale } from './i18n';

export type CoreModuleType = 'living' | 'research' | 'storage';
export type LinkKind = 'corridor' | 'power' | 'water';

export interface ModuleCatalogItem {
  id: string;
  isCore?: boolean;
  color: string;
  radius: number;
  name: Record<Locale, string>;
  cap: Record<Locale, string>;
  desc: Record<Locale, string>;
}

export interface ModuleCategory {
  id: string;
  title: Record<Locale, string>;
  items: ModuleCatalogItem[];
}

export const PRESSURIZED_TYPES = new Set<string>([
  'living',
  'research',
  'storage',
  'greenhouse',
  'shelter',
  'workshop',
  'gym',
  'sanitation',
  'junction',
  'garage',
]);

export const CORE_MODULES: ModuleCatalogItem[] = [
  {
    id: 'living',
    isCore: true,
    color: '#d9cfc3',
    radius: 2.35,
    name: { ru: 'Жилой модуль', kk: 'Тұрғын модуль', en: 'Living Dome' },
    cap: { ru: 'до 6 чел. · 14 т', kk: '6 адамға дейін · 14 т', en: 'up to 6 crew · 14 t' },
    desc: {
      ru: 'Герметичный купол для проживания экипажа, каюты, камбуз и система жизнеобеспечения.',
      kk: 'Экипаж тұратын герметикалық күмбез, каюталар және өмірді қамтамасыз ету жүйесі.',
      en: 'Pressurized crew habitat dome with bunks, galley, and life-support system.',
    },
  },
  {
    id: 'research',
    isCore: true,
    color: '#43b991',
    radius: 1.95,
    name: { ru: 'Лаборатория', kk: 'Зертхана', en: 'Research Lab' },
    cap: { ru: '3–4 исследователя', kk: '3–4 зерттеуші', en: '3–4 scientists' },
    desc: {
      ru: 'Стеклянный купол для анализа марсианского грунта, воды и биологических проб.',
      kk: 'Марс топырағын, суды және биоүлгілерді талдауға арналған шыны күмбез.',
      en: 'Glass-domed laboratory for Martian regolith, water, and astrobiology analysis.',
    },
  },
  {
    id: 'storage',
    isCore: true,
    color: '#6cb6cf',
    radius: 1.95,
    name: { ru: 'Склад', kk: 'Қойма', en: 'Storage Bunker' },
    cap: { ru: 'до 15 т грузов', kk: '15 т дейін жүк', en: 'up to 15 t cargo' },
    desc: {
      ru: 'Бронированный бункер для запасных частей, инструментов, продовольствия и баков.',
      kk: 'Қосалқы бөлшектер, құралдар мен азық-түлік сақтайтын сауытты бункер.',
      en: 'Armored bunker for spare parts, tools, rations, and reserve tanks.',
    },
  },
];

export const EXTRA_CATEGORIES: ModuleCategory[] = [
  {
    id: 'power',
    title: { ru: 'Энергетика и тепло', kk: 'Энергетика және жылу', en: 'Power & Thermal' },
    items: [
      {
        id: 'solar_field',
        color: '#0ea5e9',
        radius: 2.0,
        name: { ru: 'Солнечная панель', kk: 'Күн панелі', en: 'Solar Panel' },
        cap: { ru: '+12 кВт днём · 2.5 т', kk: '+12 кВт күндіз · 2.5 т', en: '+12 kW day · 2.5 t' },
        desc: {
          ru: 'Солнечные панели: основной источник энергии днём, чувствительны к пылевым бурям.',
          kk: 'Күн панельдері: күндізгі негізгі энергия көзі, шаңды дауылға тәуелді.',
          en: 'Photovoltaic field for daytime power; attenuated during dust storms.',
        },
      },
      {
        id: 'kilopower',
        color: '#f59e0b',
        radius: 1.95,
        name: { ru: 'Реактор', kk: 'Реактор', en: 'Reactor' },
        cap: { ru: '+10 кВт 24/7 · 4.8 т', kk: '+10 кВт 24/7 · 4.8 т', en: '+10 kW 24/7 · 4.8 t' },
        desc: {
          ru: 'Компактный ядерный реактор (KRUSTY): стабильная энергия ночью и в пылевую бурю.',
          kk: 'Шағын ядролық реактор (KRUSTY): түнде және шаңды дауылда тұрақты қуат.',
          en: 'Compact nuclear reactor (KRUSTY): steady power through nights and dust storms.',
        },
      },
      {
        id: 'battery',
        color: '#eab308',
        radius: 1.6,
        name: { ru: 'Аккумуляторный блок', kk: 'Аккумулятор блогы', en: 'Battery Bank' },
        cap: { ru: '+100 кВт·ч · 3.2 т', kk: '+100 кВт·сағ · 3.2 т', en: '+100 kWh · 3.2 t' },
        desc: {
          ru: 'Накопитель энергии для автономной работы базы при дефиците генерации.',
          kk: 'Қуат тапшылығы кезінде базаны дербес ұстайтын энергия жинақтағыш.',
          en: 'Energy storage bank extending autonomy during power shortfalls.',
        },
      },
      {
        id: 'radiator',
        color: '#94a3b8',
        radius: 1.8,
        name: { ru: 'Радиаторы охлаждения', kk: 'Салқындату радиаторы', en: 'Thermal Radiators' },
        cap: { ru: 'Сброс тепла', kk: 'Жылу шығару', en: 'Heat rejection' },
        desc: {
          ru: 'Внешние панели для отвода избыточного тепла от энергоустановок.',
          kk: 'Энергоқондырғылардан артық жылуды шығаратын сыртқы панельдер.',
          en: 'External thermal fins rejecting waste heat into the thin atmosphere.',
        },
      },
    ],
  },
  {
    id: 'isru',
    title: { ru: 'Ресурсы (ISRU)', kk: 'Ресурстар (ISRU)', en: 'Resources (ISRU)' },
    items: [
      {
        id: 'greenhouse',
        color: '#22c55e',
        radius: 2.1,
        name: { ru: 'Оранжерея', kk: 'Жылыжай', en: 'Greenhouse' },
        cap: { ru: 'Пища + O₂ · 7.5 т', kk: 'Тамақ + O₂ · 7.5 т', en: 'Food + O₂ · 7.5 t' },
        desc: {
          ru: 'Гидропонный купол: выращивание еды и переработка CO₂ в кислород.',
          kk: 'Гидропоника күмбезі: азық өсіру және CO₂-ні оттегіге айналдыру.',
          en: 'Hydroponic dome producing fresh food and recycling CO₂ into O₂.',
        },
      },
      {
        id: 'drill',
        color: '#64748b',
        radius: 1.65,
        name: { ru: 'Буровая ISRU 3-в-1', kk: 'Бұрғылау ISRU 3-в-1', en: 'ISRU 3-in-1 Drill' },
        cap: { ru: 'Лёд → H₂O + O₂ · 5.5 т', kk: 'Мұз → H₂O + O₂ · 5.5 т', en: 'Ice → H₂O + O₂ · 5.5 t' },
        desc: {
          ru: 'Добыча подповерхностного льда, фильтрация воды и электролиз H₂O → O₂ + H₂.',
          kk: 'Жерасты мұзын бұрғылау, суды сүзу және H₂O → O₂ + H₂ электролизі.',
          en: 'Subsurface ice drilling, water filtration, and electrolysis to O₂ + H₂.',
        },
      },
      {
        id: 'regolith',
        color: '#d97706',
        radius: 1.8,
        name: { ru: 'Переработка реголита', kk: 'Реголит өңдеу', en: 'Regolith Processor' },
        cap: { ru: 'Стройматериалы + H₂O', kk: 'Құрылыс + H₂O', en: 'Sintering + H₂O' },
        desc: {
          ru: 'Извлечение воды из грунта и подготовка сырья для 3D-печати укрытий.',
          kk: 'Топырақтан су алу және 3D-баспа шикізатын дайындау.',
          en: 'Extracts bound water and prepares regolith feedstock for 3D printing.',
        },
      },
      {
        id: 'sabatier',
        color: '#f97316',
        radius: 1.8,
        name: { ru: 'Топливный завод', kk: 'Отын зауыты', en: 'Sabatier Plant' },
        cap: { ru: 'CH₄ + LOX', kk: 'CH₄ + LOX', en: 'CH₄ + LOX' },
        desc: {
          ru: 'Реактор Сабатье: синтез метана и жидкого кислорода для обратного старта.',
          kk: 'Сабатье реакторы: қайту зымыранына метан мен оттегі өндіру.',
          en: 'Sabatier reactor synthesizing methane and LOX propellant for ascent.',
        },
      },
    ],
  },
  {
    id: 'safety',
    title: { ru: 'Безопасность и быт', kk: 'Қауіпсіздік және тұрмыс', en: 'Safety & Support' },
    items: [
      {
        id: 'shelter',
        color: '#ef4444',
        radius: 1.95,
        name: { ru: 'Радиац. убежище', kk: 'Радиациялық пана', en: 'Radiation Shelter' },
        cap: { ru: '6 мест · ×0.4 доза · 9 т', kk: '6 орын · ×0.4 доза · 9 т', en: '6 seats · ×0.4 dose · 9 t' },
        desc: {
          ru: 'Бронированный шестиугольный бункер, снижающий дозу радиации в 2.5 раза.',
          kk: 'Радиация дозасын 2.5 есе азайтатын сауытты алтыбұрышты бункер.',
          en: 'Armored hexagonal bunker attenuating solar flare radiation by 2.5×.',
        },
      },
      {
        id: 'sanitation',
        color: '#06b6d4',
        radius: 1.55,
        name: { ru: 'Санитарный блок', kk: 'Санитарлық блок', en: 'Sanitation Unit' },
        cap: { ru: '10 чел. · вода · 4.5 т', kk: '10 адам · су · 4.5 т', en: '10 crew · water · 4.5 t' },
        desc: {
          ru: 'Замкнутый цикл очистки и рециркуляции воды до 94%.',
          kk: 'Суды 94%-ға дейін тазарту және қайта өңдеу циклі.',
          en: 'Closed-loop greywater recycling unit serving up to 10 crew.',
        },
      },
      {
        id: 'workshop',
        color: '#fb923c',
        radius: 1.85,
        name: { ru: 'Мастерская', kk: 'Шеберхана', en: 'Workshop' },
        cap: { ru: '3D-печать · 5 т', kk: '3D-баспа · 5 т', en: '3D printing · 5 t' },
        desc: {
          ru: 'Ремонтный цех для обслуживания скафандров, насосов и электроники.',
          kk: 'Скафандр, сорғы және электроника жөндеу цехы.',
          en: 'Fabrication and repair bay for EVA suits, pumps, and spares.',
        },
      },
      {
        id: 'junction',
        color: '#7d8991',
        radius: 1.5,
        name: { ru: 'Узел коридоров', kk: 'Дәліз торабы', en: 'Corridor Hub' },
        cap: { ru: 'T/X перекрёсток', kk: 'T/X қиылысы', en: 'T/X junction' },
        desc: {
          ru: 'Герметичный узел для разветвления коридоров в сетку или кольцо.',
          kk: 'Дәліздерді торға немесе сақинаға тармақтайтын герметикалық торап.',
          en: 'Pressurized T/X hub for branching corridors into redundant loops.',
        },
      },
      {
        id: 'gym',
        color: '#2dd4bf',
        radius: 1.9,
        name: { ru: 'Спортзал / Отдых', kk: 'Спортзал / Демалыс', en: 'Gym & Lounge' },
        cap: { ru: 'Профилактика 0.38g', kk: '0.38g профилактика', en: '0.38g countermeasure' },
        desc: {
          ru: 'Купол с тренажёрами для поддержания мышечной массы при марсианской гравитации.',
          kk: 'Марс гравитациясында бұлшықетті сақтауға арналған жаттығу күмбезі.',
          en: 'Exercise dome countering muscle and bone loss in Martian 0.38g.',
        },
      },
    ],
  },
  {
    id: 'logistics',
    title: { ru: 'Транспорт и наука', kk: 'Көлік және ғылым', en: 'Logistics & Science' },
    items: [
      {
        id: 'droneport',
        color: '#a855f7',
        radius: 2.0,
        name: { ru: 'Дрон-порт', kk: 'Дрон-порт', en: 'Droneport' },
        cap: { ru: 'Разведка и доставка', kk: 'Барлау және жеткізу', en: 'Aerial recon pad' },
        desc: {
          ru: 'Посадочная площадка со световым кольцом для марсианских дронов-вертолётов.',
          kk: 'Марс дрон-тікұшақтарына арналған жарық сақиналы қону алаңы.',
          en: 'Illuminated rotorcraft landing pad for aerial scouting drones.',
        },
      },
      {
        id: 'garage',
        color: '#475569',
        radius: 1.9,
        name: { ru: 'Гараж роверов', kk: 'Ровер гаражы', en: 'Rover Garage' },
        cap: { ru: 'ТО марсоходов', kk: 'Марсоход қызметі', en: 'Rover servicing' },
        desc: {
          ru: 'Ангар для хранения, ремонта и подзарядки герметичных марсоходов.',
          kk: 'Марсоходтарды сақтау, жөндеу және қуаттау ангары.',
          en: 'Maintenance bay for servicing and charging pressurized rovers.',
        },
      },
      {
        id: 'charger',
        color: '#38bdf8',
        radius: 1.5,
        name: { ru: 'Зарядная станция', kk: 'Қуаттау бекеті', en: 'Charging Pad' },
        cap: { ru: 'Для роверов и дронов', kk: 'Ровер мен дронға', en: 'Rover/drone power' },
        desc: {
          ru: 'Выносная индукционная площадка быстрой зарядки техники.',
          kk: 'Техниканы жылдам қуаттайтын сыртқы индукциялық алаң.',
          en: 'External inductive fast-charging station for surface vehicles.',
        },
      },
      {
        id: 'weather',
        color: '#cbd5e1',
        radius: 1.1,
        name: { ru: 'Метеостанция', kk: 'Метеобекет', en: 'Weather Station' },
        cap: { ru: 'Давление · пыль · рад.', kk: 'Қысым · шаң · рад.', en: 'Wind · dust · rad' },
        desc: {
          ru: 'Мачта с датчиками ветра, атмосферного давления, пыли и радиации.',
          kk: 'Жел, қысым, шаң және радиация датчиктері бар метеомұнара.',
          en: 'Sensor mast monitoring wind speed, pressure, dust opacity, and radiation.',
        },
      },
      {
        id: 'telescope',
        color: '#e2e8f0',
        radius: 1.5,
        name: { ru: 'Обсерватория', kk: 'Обсерватория', en: 'Observatory' },
        cap: { ru: 'Оптический мониторинг', kk: 'Оптикалық бақылау', en: 'Optical monitoring' },
        desc: {
          ru: 'Выносной телескоп для наблюдения неба и слежения за орбитальными аппаратами.',
          kk: 'Аспан мен орбиталық аппараттарды бақылайтын телескоп.',
          en: 'Remote optical dome for astronomy and orbital spacecraft tracking.',
        },
      },
      {
        id: 'blast_wall',
        color: '#78716c',
        radius: 1.7,
        name: { ru: 'Защитная стена', kk: 'Қорғаныс қабырғасы', en: 'Blast Wall' },
        cap: { ru: 'Экран от выхлопа', kk: 'Жалыннан қорғаныс', en: 'Plume deflector' },
        desc: {
          ru: 'Спечённая реголитовая насыпь, защищающая базу от выхлопа посадочной зоны.',
          kk: 'Базаны қону аймағының жалыны мен шаңынан қорғайтын реголит дуал.',
          en: 'Sintered regolith berm deflecting rocket exhaust debris from habitats.',
        },
      },
    ],
  },
];

export const ALL_MODULE_MAP: Record<string, ModuleCatalogItem> = Object.fromEntries([
  ...CORE_MODULES.map((m) => [m.id, m]),
  ...EXTRA_CATEGORIES.flatMap((c) => c.items.map((m) => [m.id, m])),
]);

// Ready-to-use collision-free presets (all modules >= 8m apart, orthogonal links wired)
export function buildPresetBase(presetId: 'outpost' | 'science'): {
  crew: number;
  base: SavedBase;
} {
  if (presetId === 'outpost') {
    return {
      crew: 6,
      base: {
        savedAt: new Date().toISOString(),
        modules: { living: 1, research: 1, storage: 0 },
        pos: {
          living_0: { x: 0, z: 0, ry: 0 },
          research_0: { x: 9, z: 0, ry: 0 },
          extra_sanitation_0: { x: 0, z: 9, ry: 0 },
          extra_kilopower_0: { x: -10, z: -8, ry: 0 },
          extra_solar_field_0: { x: 0, z: -9, ry: 0 },
          extra_battery_0: { x: -10, z: 0, ry: 0 },
          extra_droneport_0: { x: 10, z: 9, ry: 0 },
        },
        extras: [
          { key: 'extra_sanitation_0', type: 'sanitation', x: 0, z: 9, ry: 0 },
          { key: 'extra_kilopower_0', type: 'kilopower', x: -10, z: -8, ry: 0 },
          { key: 'extra_solar_field_0', type: 'solar_field', x: 0, z: -9, ry: 0 },
          { key: 'extra_battery_0', type: 'battery', x: -10, z: 0, ry: 0 },
          { key: 'extra_droneport_0', type: 'droneport', x: 10, z: 9, ry: 0 },
        ],
        links: [
          ['living_0', 'research_0', 'corridor'],
          ['living_0', 'extra_sanitation_0', 'corridor'],
          ['extra_kilopower_0', 'living_0', 'power'],
          ['extra_solar_field_0', 'living_0', 'power'],
          ['extra_battery_0', 'living_0', 'power'],
          ['living_0', 'research_0', 'power'],
          ['living_0', 'extra_sanitation_0', 'power'],
          ['living_0', 'extra_droneport_0', 'power'],
          ['extra_sanitation_0', 'living_0', 'water'],
        ],
      },
    };
  }

  return {
    crew: 12,
    base: {
      savedAt: new Date().toISOString(),
      modules: { living: 2, research: 1, storage: 1 },
      pos: {
        living_0: { x: -5, z: 0, ry: 0 },
        living_1: { x: 5, z: 0, ry: 0 },
        research_0: { x: 14, z: 0, ry: 0 },
        storage_0: { x: -14, z: 0, ry: 0 },
        extra_shelter_0: { x: -5, z: -9, ry: 0 },
        extra_shelter_1: { x: 5, z: -9, ry: 0 },
        extra_greenhouse_0: { x: -5, z: 9, ry: 0 },
        extra_sanitation_0: { x: 5, z: 9, ry: 0 },
        extra_drill_0: { x: 14, z: 9, ry: 0 },
        extra_kilopower_0: { x: -14, z: -10, ry: 0 },
        extra_kilopower_1: { x: 14, z: -10, ry: 0 },
        extra_solar_field_0: { x: 0, z: -17, ry: 0 },
        extra_battery_0: { x: -14, z: 9, ry: 0 },
        extra_droneport_0: { x: 22, z: 0, ry: 0 },
      },
      extras: [
        { key: 'extra_shelter_0', type: 'shelter', x: -5, z: -9, ry: 0 },
        { key: 'extra_shelter_1', type: 'shelter', x: 5, z: -9, ry: 0 },
        { key: 'extra_greenhouse_0', type: 'greenhouse', x: -5, z: 9, ry: 0 },
        { key: 'extra_sanitation_0', type: 'sanitation', x: 5, z: 9, ry: 0 },
        { key: 'extra_drill_0', type: 'drill', x: 14, z: 9, ry: 0 },
        { key: 'extra_kilopower_0', type: 'kilopower', x: -14, z: -10, ry: 0 },
        { key: 'extra_kilopower_1', type: 'kilopower', x: 14, z: -10, ry: 0 },
        { key: 'extra_solar_field_0', type: 'solar_field', x: 0, z: -17, ry: 0 },
        { key: 'extra_battery_0', type: 'battery', x: -14, z: 9, ry: 0 },
        { key: 'extra_droneport_0', type: 'droneport', x: 22, z: 0, ry: 0 },
      ],
      links: [
        ['storage_0', 'living_0', 'corridor'],
        ['living_0', 'living_1', 'corridor'],
        ['living_1', 'research_0', 'corridor'],
        ['living_0', 'extra_shelter_0', 'corridor'],
        ['living_1', 'extra_shelter_1', 'corridor'],
        ['living_0', 'extra_greenhouse_0', 'corridor'],
        ['living_1', 'extra_sanitation_0', 'corridor'],
        ['extra_kilopower_0', 'living_0', 'power'],
        ['extra_kilopower_1', 'living_1', 'power'],
        ['extra_solar_field_0', 'extra_shelter_0', 'power'],
        ['extra_battery_0', 'living_0', 'power'],
        ['living_0', 'extra_shelter_0', 'power'],
        ['living_1', 'extra_shelter_1', 'power'],
        ['living_0', 'extra_greenhouse_0', 'power'],
        ['living_1', 'extra_sanitation_0', 'power'],
        ['living_1', 'research_0', 'power'],
        ['research_0', 'extra_drill_0', 'power'],
        ['research_0', 'extra_droneport_0', 'power'],
        ['extra_sanitation_0', 'living_0', 'water'],
        ['extra_sanitation_0', 'living_1', 'water'],
        ['extra_sanitation_0', 'extra_greenhouse_0', 'water'],
      ],
    },
  };
}

export function validateHabitatBase(base: SavedBase | null, locale: Locale): string[] {
  const errors: string[] = [];
  const labelOf = (type: string) => ALL_MODULE_MAP[type]?.name[locale] || type;
  const connLabel = (k: string) =>
    k === 'power'
      ? locale === 'en'
        ? '⚡ Cable'
        : locale === 'kk'
          ? '⚡ Кабель'
          : '⚡ Кабель'
      : k === 'water'
        ? locale === 'en'
          ? '💧 Water'
          : locale === 'kk'
            ? '💧 Су'
            : '💧 Вода'
        : locale === 'en'
          ? 'Corridor'
          : locale === 'kk'
            ? 'Дәліз'
            : 'Коридор';

  const mods = base?.modules || { living: 0, research: 0, storage: 0 };
  const extras = base?.extras || [];
  const links = base?.links || [];
  const hasExtra = (t: string) => extras.some((e) => e.type === t);

  if ((mods.living || 0) < 1) {
    errors.push(
      locale === 'en'
        ? 'Missing Living Dome (at least 1 required).'
        : locale === 'kk'
          ? 'Тұрғын модуль жоқ (кемінде 1 қажет).'
          : 'Нет жилого модуля (нужен минимум 1).'
    );
  }
  if (!hasExtra('solar_field') && !hasExtra('kilopower')) {
    errors.push(
      locale === 'en'
        ? 'No power source (add a Solar Panel or Reactor).'
        : locale === 'kk'
          ? 'Энергия көзі жоқ (Күн панелін немесе Реактор қосыңыз).'
          : 'Нет источника питания (добавьте Солнечную панель или Реактор).'
    );
  }
  if (
    !hasExtra('sanitation') &&
    !hasExtra('regolith') &&
    !hasExtra('drill') &&
    !hasExtra('greenhouse')
  ) {
    errors.push(
      locale === 'en'
        ? 'No water system (add Sanitation, ISRU Drill, Regolith, or Greenhouse).'
        : locale === 'kk'
          ? 'Су жүйесі жоқ (Санитарлық блок, Бұрғылау ISRU немесе Жылыжай қосыңыз).'
          : 'Нет системы воды (добавьте Санитарный блок, Буровую ISRU, Переработку реголита или Оранжерею).'
    );
  }
  if (!hasExtra('droneport') && !hasExtra('garage')) {
    errors.push(
      locale === 'en'
        ? 'No transport/landing pad (add a Droneport or Rover Garage).'
        : locale === 'kk'
          ? 'Көлік/қону алаңы жоқ (Дрон-порт немесе Ровер гаражын қосыңыз).'
          : 'Нет транспортной/посадочной площадки (добавьте Дрон-порт или Гараж роверов).'
    );
  }

  const getConns = (key: string) => {
    const s = new Set<string>();
    links.forEach(([k1, k2, kind = 'corridor']) => {
      if (k1 === key || k2 === key) s.add(kind);
    });
    return s;
  };

  const posKeys = Object.keys(base?.pos || {});
  const checkCore = (type: CoreModuleType, reqs: LinkKind[]) => {
    const keys = posKeys.filter((k) => k.startsWith(`${type}_`));
    keys.forEach((k, idx) => {
      const conns = getConns(k);
      const missing = reqs.filter((r) => !conns.has(r));
      if (missing.length) {
        const mNames = missing.map(connLabel).join(', ');
        errors.push(
          locale === 'en'
            ? `${labelOf(type)} #${idx + 1}: missing connections (${mNames}).`
            : locale === 'kk'
              ? `${labelOf(type)} #${idx + 1}: қосылмаған (${mNames}).`
              : `${labelOf(type)} #${idx + 1}: не подключено (${mNames}).`
        );
      }
    });
  };
  checkCore('living', ['power', 'water']);
  checkCore('research', ['power', 'corridor']);

  const extraReqs: Record<string, LinkKind[]> = {
    garage: ['corridor', 'power'],
    greenhouse: ['corridor', 'power', 'water'],
    shelter: ['corridor', 'power'],
    workshop: ['corridor', 'power'],
    gym: ['corridor', 'power'],
    sanitation: ['corridor', 'power', 'water'],
    sabatier: ['power'],
    regolith: ['power'],
    drill: ['power'],
    charger: ['power'],
    droneport: ['power'],
    weather: ['power'],
    telescope: ['power'],
    radiator: ['power'],
  };
  extras.forEach((ex) => {
    const reqs = extraReqs[ex.type];
    if (!reqs) return;
    const conns = getConns(ex.key);
    const missing = reqs.filter((r) => !conns.has(r));
    if (missing.length) {
      const mNames = missing.map(connLabel).join(', ');
      errors.push(
        locale === 'en'
          ? `${labelOf(ex.type)}: missing connections (${mNames}).`
          : locale === 'kk'
            ? `${labelOf(ex.type)}: қосылмаған (${mNames}).`
            : `${labelOf(ex.type)}: не подключено (${mNames}).`
      );
    }
  });

  return errors;
}

export interface HabitatUiCopy {
  crew: string;
  crewUnit: string;
  presetOutpost: string;
  presetScience: string;
  btnValidateSave: string;
  btnClear: string;
  confirmClear: string;
  clearedToast: string;
  presetLoadedToast: (name: string) => string;
  viewTop: string;
  viewFront: string;
  viewIso: string;
  measureBtn: string;
  measureActive: string;
  fullscreenBtn: string;
  exitFullscreenBtn: string;
  snapOn: string;
  snapOff: string;
  rotateBtn: string;
  deleteBtn: string;
  focusBtn: string;
  paletteTitle: string;
  paletteSub: string;
  linksSection: string;
  coreSection: string;
  linkCorridor: string;
  linkPower: string;
  linkWater: string;
  linkPickFirst: (lbl: string) => string;
  linkPickSecond: (lbl: string) => string;
  linkCorridorDenied: string;
  linkCreated: string;
  kpiMass: string;
  kpiPower: string;
  kpiRad: string;
  kpiSurv: string;
  kpiModules: string;
  selectedNone: string;
  selectedHint: string;
  linkSelected: string;
  modalOkTitle: string;
  modalOkDesc: string;
  modalErrTitle: string;
  modalErrDesc: string;
  modalOkBtn: string;
  emptyHint: string;
  emptyMissionHint: (code: string) => string;
  btnOpenAiOpt: string;
  btnAskHint: string;
  btnToMission: string;
}

export const HABITAT_UI: Record<Locale, HabitatUiCopy> = {
  ru: {
    crew: 'Экипаж',
    crewUnit: 'чел.',
    presetOutpost: 'Пресет: Форпост (6)',
    presetScience: 'Пресет: Научная (12)',
    btnValidateSave: 'Проверить и сохранить',
    btnClear: 'Очистить',
    confirmClear: 'Удалить все модули и соединения на 3D-сцене?',
    clearedToast: '3D-база очищена',
    presetLoadedToast: (n) => `Загружен пресет «${n}»`,
    viewTop: 'Сверху (7)',
    viewFront: 'Спереди (1)',
    viewIso: 'Изометрия (0)',
    measureBtn: 'Измерить',
    measureActive: 'Линейка (Esc)',
    fullscreenBtn: 'На весь экран (F)',
    exitFullscreenBtn: 'Свернуть (F)',
    snapOn: 'Сетка 1м: ВКЛ',
    snapOff: 'Сетка 1м: ВЫКЛ',
    rotateBtn: 'Повернуть (R)',
    deleteBtn: 'Удалить (Del)',
    focusBtn: 'Фокус',
    paletteTitle: 'Каталог модулей',
    paletteSub: 'Клик — добавить в 3D · перетаскивание на сетке · R — поворот',
    linksSection: 'Магистрали (90°)',
    coreSection: 'Базовые купола',
    linkCorridor: 'Коридор',
    linkPower: 'Кабель',
    linkWater: 'Вода',
    linkPickFirst: (l) => `${l}: выберите 1-й модуль (Esc — отмена)`,
    linkPickSecond: (l) => `${l}: выберите 2-й модуль (Esc — отмена)`,
    linkCorridorDenied: 'Коридор соединяет только герметичные модули! Используйте Кабель или Воду.',
    linkCreated: 'Соединение 90° добавлено',
    kpiMass: 'Масса',
    kpiPower: 'Энергобаланс',
    kpiRad: 'Радиация',
    kpiSurv: 'Выживаемость',
    kpiModules: 'Модулей',
    selectedNone: 'Ничего не выбрано',
    selectedHint: 'Клик по модулю — выбрать · ЛКМ перетащить · R повернуть · Del удалить',
    linkSelected: 'Соединительная линия',
    modalOkTitle: 'База успешно проверена и сохранена!',
    modalOkDesc:
      'Все обязательные системы (жильё, энергия, вода, транспорт и подключения) в порядке. База синхронизирована с Обзором, Академией, Стресс-тестом и QYZYL AI.',
    modalErrTitle: 'Не выполнены требования к базе',
    modalErrDesc: 'Подключите недостающие системы (изменения на сцене всё равно синхронизированы):',
    modalOkBtn: 'Понятно',
    emptyHint: 'Сцена пуста — добавьте модули справа, выберите пресет или соберите базу в ИИ-оптимизации.',
    emptyMissionHint: (code) =>
      `Активна миссия ${code}: соберите базу вручную из каталога модулей справа, чтобы честно выполнить практическое задание.`,
    btnOpenAiOpt: 'Собрать с ИИ',
    btnAskHint: 'Попросить подсказку',
    btnToMission: 'К условиям миссии',
  },
  kk: {
    crew: 'Экипаж',
    crewUnit: 'адам',
    presetOutpost: 'Пресет: Форпост (6)',
    presetScience: 'Пресет: Ғылыми (12)',
    btnValidateSave: 'Тексеру және сақтау',
    btnClear: 'Тазарту',
    confirmClear: '3D-сахнадағы барлық модульдер мен байланыстарды өшіресіз бе?',
    clearedToast: '3D-база тазартылды',
    presetLoadedToast: (n) => `«${n}» пресеті жүктелді`,
    viewTop: 'Үстінен (7)',
    viewFront: 'Алдынан (1)',
    viewIso: 'Изометрия (0)',
    measureBtn: 'Өлшеу',
    measureActive: 'Сызғыш (Esc)',
    fullscreenBtn: 'Толық экран (F)',
    exitFullscreenBtn: 'Кішірейту (F)',
    snapOn: 'Тор 1м: ҚОСУЛЫ',
    snapOff: 'Тор 1м: ӨШІРУЛІ',
    rotateBtn: 'Бұру (R)',
    deleteBtn: 'Жою (Del)',
    focusBtn: 'Фокус',
    paletteTitle: 'Модульдер каталогы',
    paletteSub: 'Басу — 3D-ге қосу · торда сүйреу · R — бұру',
    linksSection: 'Желілер (90°)',
    coreSection: 'Негізгі күмбездер',
    linkCorridor: 'Дәліз',
    linkPower: 'Кабель',
    linkWater: 'Су',
    linkPickFirst: (l) => `${l}: 1-модульді таңдаңыз (Esc — бас тарту)`,
    linkPickSecond: (l) => `${l}: 2-модульді таңдаңыз (Esc — бас тарту)`,
    linkCorridorDenied: 'Дәліз тек герметикалық модульдерді қосады! Кабель немесе Суды таңдаңыз.',
    linkCreated: '90° байланыс қосылды',
    kpiMass: 'Масса',
    kpiPower: 'Энергия',
    kpiRad: 'Радиация',
    kpiSurv: 'Төзімділік',
    kpiModules: 'Модуль',
    selectedNone: 'Ештеңе таңдалмаған',
    selectedHint: 'Модульді басу — таңдау · сүйреу — жылжыту · R бұру · Del жою',
    linkSelected: 'Қосу желісі',
    modalOkTitle: 'База сәтті тексеріліп сақталды!',
    modalOkDesc:
      'Барлық міндетті жүйелер (тұрғын үй, энергия, су, көлік және қосылымдар) дайын. База Шолу, Академия және QYZYL AI-мен синхрондалды.',
    modalErrTitle: 'База талаптары толық емес',
    modalErrDesc: 'Жетіспейтін жүйелерді қосыңыз (сахнадағы өзгерістер сақталды):',
    modalOkBtn: 'Түсінікті',
    emptyHint: 'Сахна бос — оң жақтан модуль қосыңыз, пресет таңдаңыз немесе AI-оңтайландырумен жинаңыз.',
    emptyMissionHint: (code) =>
      `${code} миссиясы белсенді: практикалық тапсырманы адал орындау үшін базаны оң жақтағы каталогтан қолмен құрастырыңыз.`,
    btnOpenAiOpt: 'ЖИ-мен құрастыру',
    btnAskHint: 'Кеңес сұрау',
    btnToMission: 'Миссия шарттарына',
  },
  en: {
    crew: 'Crew',
    crewUnit: 'crew',
    presetOutpost: 'Preset: Outpost (6)',
    presetScience: 'Preset: Science (12)',
    btnValidateSave: 'Validate & Save',
    btnClear: 'Clear',
    confirmClear: 'Remove all modules and connections from the 3D scene?',
    clearedToast: '3D base cleared',
    presetLoadedToast: (n) => `Loaded "${n}" preset`,
    viewTop: 'Top (7)',
    viewFront: 'Front (1)',
    viewIso: 'Iso (0)',
    measureBtn: 'Measure',
    measureActive: 'Ruler (Esc)',
    fullscreenBtn: 'Fullscreen (F)',
    exitFullscreenBtn: 'Exit FS (F)',
    snapOn: '1m Snap: ON',
    snapOff: '1m Snap: OFF',
    rotateBtn: 'Rotate (R)',
    deleteBtn: 'Delete (Del)',
    focusBtn: 'Focus',
    paletteTitle: 'Module Catalog',
    paletteSub: 'Click to spawn in 3D · drag on grid · R to rotate',
    linksSection: 'Conduits (90°)',
    coreSection: 'Core Domes',
    linkCorridor: 'Corridor',
    linkPower: 'Cable',
    linkWater: 'Water',
    linkPickFirst: (l) => `${l}: pick 1st module (Esc to cancel)`,
    linkPickSecond: (l) => `${l}: pick 2nd module (Esc to cancel)`,
    linkCorridorDenied: 'Corridors only connect pressurized modules! Use Cable or Water.',
    linkCreated: '90° connection added',
    kpiMass: 'Mass',
    kpiPower: 'Power Balance',
    kpiRad: 'Radiation',
    kpiSurv: 'Survival',
    kpiModules: 'Modules',
    selectedNone: 'Nothing selected',
    selectedHint: 'Click to select · Drag to move · R to rotate · Del to remove',
    linkSelected: 'Orthogonal Link',
    modalOkTitle: 'Base Validated & Saved!',
    modalOkDesc:
      'All required systems (living, power, water, transport, and connections) passed. Synced live with Overview, Academy, Stress Test & QYZYL AI.',
    modalErrTitle: 'Base Requirements Incomplete',
    modalErrDesc: 'Connect the missing items below (your layout edits remain synced):',
    modalOkBtn: 'Got it',
    emptyHint: 'Empty canvas — spawn modules on the right, pick a preset, or generate with AI Optimization.',
    emptyMissionHint: (code) =>
      `Mission ${code} active: assemble your habitat manually from the module catalog on the right to complete the hands-on challenge.`,
    btnOpenAiOpt: 'Build with AI',
    btnAskHint: 'Ask for a Hint',
    btnToMission: 'Mission Brief',
  },
};
