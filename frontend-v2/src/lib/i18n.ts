export type Locale = 'ru' | 'kk' | 'en';

export type RouteId =
  | 'dashboard'
  | 'academy'
  | 'atlas'
  | 'ares'
  | 'argus'
  | 'optimization';

const STORAGE_KEY = 'aresplan-language';

export function loadLocale(): Locale {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'ru' || raw === 'kk' || raw === 'en') return raw;
  } catch {
    // ignore storage failures
  }
  return 'ru';
}

export function saveLocale(loc: Locale) {
  try {
    localStorage.setItem(STORAGE_KEY, loc);
  } catch {
    // ignore
  }
  document.documentElement.lang = loc;
}

export const LOCALE_OPTIONS = [
  { value: 'ru' as const, label: 'RU' },
  { value: 'kk' as const, label: 'ҚАЗ' },
  { value: 'en' as const, label: 'EN' },
];

export interface UiCopy {
  tabs: Record<RouteId, { label: string; title: string; subtitle: string }>;
  saveProject: string;
  savedToast: string;
  apiOnline: string;
  apiOffline: string;
  overview: {
    siteCard: string;
    crewCard: string;
    powerCard: string;
    survivalCard: string;
    previewTitle: string;
    previewSub: string;
    emptyBase: string;
    modulesUnit: string;
    crewUnit: string;
    openTutor: string;
    nextModules: string;
    nextModulesSub: string;
  };
  migration: {
    badge: string;
    readyNote: string;
    backToOverview: string;
    askTutor: string;
  };
  tutor: {
    fabTitle: string;
    title: string;
    live: string;
    offline: string;
    thinking: string;
    placeholder: string;
    clearTitle: string;
    closeTitle: string;
    sendLabel: string;
    noBaseChip: string;
    emptyTitle: string;
    quick: Array<{ icon: 'base' | 'boost' | 'physics'; text: string }>;
  };
}

export const COPY: Record<Locale, UiCopy> = {
  ru: {
    tabs: {
      dashboard: {
        label: 'Обзор',
        title: 'Обзор миссии',
        subtitle: 'Живая телеметрия 3D-базы, участка Марса и параметров выживаемости',
      },
      academy: {
        label: 'Академия',
        title: 'Академия QYZYL',
        subtitle: 'STEM-миссии M-01…M-05, физика Марса и кабинет учителя',
      },
      atlas: {
        label: 'Анализ рельефа',
        title: 'Анализ рельефа Марса',
        subtitle: 'Интерактивная карта NASA Mars Trek, высоты MOLA и 3D-рельеф',
      },
      ares: {
        label: 'Конструктор',
        title: '3D-конструктор базы',
        subtitle: 'Проектирование куполов, реакторов, убежищ и ортогональных магистралей',
      },
      argus: {
        label: 'Стресс-тест',
        title: 'Стресс-тестирование',
        subtitle: 'Симуляция пылевых бурь, солнечных вспышек и комбинированных катастроф',
      },
      optimization: {
        label: 'ИИ-оптимизация',
        title: 'ИИ-оптимизация (ГА)',
        subtitle: 'Эволюционный генетический алгоритм и Парето-фронт масса / выживаемость',
      },
    },
    saveProject: 'Сохранить проект',
    savedToast: 'Проект сохранён в браузере',
    apiOnline: 'API: Online',
    apiOffline: 'Offline mode',
    overview: {
      siteCard: 'Участок Марса',
      crewCard: 'Экипаж и модули',
      powerCard: 'Энергобаланс и масса',
      survivalCard: 'Выживаемость',
      previewTitle: '3D-обзор сохранённой базы',
      previewSub: 'Общий Three.js движок из mars-models-3d.js · авто-вращение камеры',
      emptyBase: 'Сохранённой 3D-базы пока нет — показана демо-сцена. Соберите базу в конструкторе, и она синхронизируется автоматически.',
      modulesUnit: 'мод.',
      crewUnit: 'чел.',
      openTutor: 'Разобрать с QYZYL AI',
      nextModules: 'Модули платформы',
      nextModulesSub: 'Все 6 разделов связаны общим состоянием проекта и хранилищем 3D-базы',
    },
    migration: {
      badge: 'Liquid Glass Shell',
      readyNote: 'Каркас вкладки готов на React 19 + Liquid Glass UI с общими движками models.js, base-store.js и mars-models-3d.js. Следующим шагом переносим сюда интерактив этой вкладки.',
      backToOverview: 'На обзор',
      askTutor: 'Спросить у QYZYL AI',
    },
    tutor: {
      fabTitle: 'Открыть QYZYL AI',
      title: 'QYZYL AI',
      live: 'Gemini Live',
      offline: 'Offline',
      thinking: 'Думаю…',
      placeholder: 'Спроси у QYZYL AI...',
      clearTitle: 'Новый чат',
      closeTitle: 'Закрыть (Esc)',
      sendLabel: 'Отправить',
      noBaseChip: 'База не собрана',
      emptyTitle: 'Чем помочь по твоей базе?',
      quick: [
        { icon: 'base', text: 'Разбери мою текущую базу' },
        { icon: 'boost', text: 'Что улучшить в первую очередь?' },
        { icon: 'physics', text: 'Объясни физику этого сценария' },
      ],
    },
  },
  kk: {
    tabs: {
      dashboard: {
        label: 'Шолу',
        title: 'Миссия шолуы',
        subtitle: '3D-базаның, Марс аймағының және төзімділік көрсеткіштерінің телеметриясы',
      },
      academy: {
        label: 'Академия',
        title: 'QYZYL Академиясы',
        subtitle: 'M-01…M-05 STEM миссиялары, Марс физикасы және мұғалім кабинеті',
      },
      atlas: {
        label: 'Рельеф талдауы',
        title: 'Марс жер бедерін талдау',
        subtitle: 'NASA Mars Trek интерактивті картасы, MOLA биіктігі және 3D-рельеф',
      },
      ares: {
        label: 'Конструктор',
        title: '3D-база конструкторы',
        subtitle: 'Күмбездер, реакторлар, пана және ортогоналды желілерді жобалау',
      },
      argus: {
        label: 'Стресс-тест',
        title: 'Стресс-тестілеу',
        subtitle: 'Шаңды дауыл, күн жарқылы және аралас апаттарды модельдеу',
      },
      optimization: {
        label: 'AI-оңтайландыру',
        title: 'AI-оңтайландыру (ГА)',
        subtitle: 'Эволюциялық генетикалық алгоритм және Парето-фронт',
      },
    },
    saveProject: 'Жобаны сақтау',
    savedToast: 'Жоба браузерде сақталды',
    apiOnline: 'API: Online',
    apiOffline: 'Offline mode',
    overview: {
      siteCard: 'Марс аймағы',
      crewCard: 'Экипаж және модульдер',
      powerCard: 'Энергия және масса',
      survivalCard: 'Төзімділік',
      previewTitle: 'Сақталған базаның 3D-шолуы',
      previewSub: 'mars-models-3d.js ортақ Three.js қозғалтқышы · камера айналуы',
      emptyBase: 'Сақталған 3D-база әлі жоқ — демо-сахна көрсетілуде. Конструкторда база құрастырсаңыз, автоматты синхрондалады.',
      modulesUnit: 'мод.',
      crewUnit: 'адам',
      openTutor: 'QYZYL AI-мен талдау',
      nextModules: 'Платформа модульдері',
      nextModulesSub: 'Барлық 6 бөлім ортақ жоба күйімен және 3D-база қоймасымен байланысқан',
    },
    migration: {
      badge: 'Liquid Glass Shell',
      readyNote: 'React 19 + Liquid Glass UI қаңқасы models.js, base-store.js және mars-models-3d.js қозғалтқыштарымен дайын. Келесі қадамда осы бөлімнің интерактивын көшіреміз.',
      backToOverview: 'Шолуға өту',
      askTutor: 'QYZYL AI-дан сұрау',
    },
    tutor: {
      fabTitle: 'QYZYL AI ашу',
      title: 'QYZYL AI',
      live: 'Gemini Live',
      offline: 'Offline',
      thinking: 'Ойланудамын…',
      placeholder: 'QYZYL AI-дан сұра...',
      clearTitle: 'Жаңа чат',
      closeTitle: 'Жабу (Esc)',
      sendLabel: 'Жіберу',
      noBaseChip: 'База салынбаған',
      emptyTitle: 'Базаң бойынша не көмек керек?',
      quick: [
        { icon: 'base', text: 'Қазіргі базамды талдап бер' },
        { icon: 'boost', text: 'Бірінші кезекте нені жақсарту керек?' },
        { icon: 'physics', text: 'Осы сценарийдің физикасын түсіндір' },
      ],
    },
  },
  en: {
    tabs: {
      dashboard: {
        label: 'Overview',
        title: 'Mission Overview',
        subtitle: 'Live 3D base telemetry, Mars site profile, and survival metrics',
      },
      academy: {
        label: 'Academy',
        title: 'QYZYL Academy',
        subtitle: 'STEM missions M-01…M-05, Mars physics quizzes, and Teacher Dashboard',
      },
      atlas: {
        label: 'Terrain',
        title: 'Mars Terrain Analysis',
        subtitle: 'Interactive NASA Mars Trek map, MOLA elevation, and 3D terrain',
      },
      ares: {
        label: 'Designer',
        title: '3D Habitat Designer',
        subtitle: 'Place pressurized domes, reactors, shelters, and orthogonal conduits',
      },
      argus: {
        label: 'Stress Test',
        title: 'Stress Testing',
        subtitle: 'Simulate dust storms, solar flares, and combined disaster scenarios',
      },
      optimization: {
        label: 'AI Optimizer',
        title: 'AI Optimization (GA)',
        subtitle: 'Evolutionary genetic algorithm and Mass vs Survival Pareto front',
      },
    },
    saveProject: 'Save project',
    savedToast: 'Project saved in browser',
    apiOnline: 'API: Online',
    apiOffline: 'Offline mode',
    overview: {
      siteCard: 'Mars Landing Site',
      crewCard: 'Crew & Modules',
      powerCard: 'Power & Mass',
      survivalCard: 'Survival Score',
      previewTitle: 'Saved 3D Base Preview',
      previewSub: 'Shared Three.js engine from mars-models-3d.js · live orbit',
      emptyBase: 'No saved 3D base found yet — showing a demo layout. Build a base in the Designer and it syncs automatically.',
      modulesUnit: 'mod.',
      crewUnit: 'crew',
      openTutor: 'Review with QYZYL AI',
      nextModules: 'Platform Modules',
      nextModulesSub: 'All 6 tabs share unified project state and the 3D base store',
    },
    migration: {
      badge: 'Liquid Glass Shell',
      readyNote: 'This tab shell is ready on React 19 + Liquid Glass UI backed by models.js, base-store.js, and mars-models-3d.js. Next step: migrate this tab’s full interactive view.',
      backToOverview: 'Back to Overview',
      askTutor: 'Ask QYZYL AI',
    },
    tutor: {
      fabTitle: 'Open QYZYL AI',
      title: 'QYZYL AI',
      live: 'Gemini Live',
      offline: 'Offline',
      thinking: 'Thinking…',
      placeholder: 'Ask QYZYL AI...',
      clearTitle: 'New chat',
      closeTitle: 'Close (Esc)',
      sendLabel: 'Send',
      noBaseChip: 'No base built yet',
      emptyTitle: 'How can I help with your base?',
      quick: [
        { icon: 'base', text: 'Analyze my current base' },
        { icon: 'boost', text: 'What should I improve first?' },
        { icon: 'physics', text: 'Explain the physics of this scenario' },
      ],
    },
  },
};
