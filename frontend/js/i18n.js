const words = {
  ru: {
    'WORKSPACE':'РАБОЧЕЕ ПРОСТРАНСТВО','Dashboard':'Панель управления','Terrain Analysis':'Анализ рельефа','Habitat Designer':'Проектирование базы','Stress Testing':'Стресс-тестирование','AI Optimization':'ИИ-оптимизация','LOCAL DEMO MODE':'ЛОКАЛЬНЫЙ ДЕМО-РЕЖИМ','Engineering estimates are illustrative, not mission-certified.':'Инженерные оценки демонстрационные и не сертифицированы для миссий.','Save project':'Сохранить проект','DEMONSTRATION DATA':'ДЕМОНСТРАЦИОННЫЕ ДАННЫЕ','LANGUAGE':'ЯЗЫК','Language':'Язык','Mission overview':'Обзор миссии','Terrain analysis':'Анализ рельефа','Habitat designer':'Проектирование базы','Stress testing':'Стресс-тестирование','AI optimization':'ИИ-оптимизация','SITE':'УЧАСТОК','Location:':'Местоположение:','Coordinates:':'Координаты:','Terrain:':'Рельеф:','HABITAT CONFIGURATION':'КОНФИГУРАЦИЯ БАЗЫ','Crew:':'Экипаж:','Components:':'Модули:','Solar panels:':'Солнечные панели:','Regolith shielding assumption:':'Допущение по защите реголитом:','Battery:':'Аккумулятор:','STRESS TEST':'СТРЕСС-ТЕСТ','No simulation run.':'Моделирование не запускалось.','OPTIMIZATION':'ОПТИМИЗАЦИЯ','No candidate search run.':'Поиск вариантов не запускался.','No live terrain data is connected.':'Данные рельефа не подключены.','not_run':'не запускался','dust':'пылевая буря','radiation':'радиация','temperature':'температура','power':'энергия','equipment':'оборудование',
    'CURRENT SITE':'ТЕКУЩИЙ УЧАСТОК','CREW / HABITAT':'ЭКИПАЖ / БАЗА','BASELINE POWER MARGIN':'БАЛАНС ЭНЕРГИИ','LATEST STRESS RUN':'ПОСЛЕДНИЙ СТРЕСС-ТЕСТ','crew':'чел.','configured components':'компонентов в проекте','Illustrative panel/load assumptions':'Демонстрационные параметры панелей и нагрузки','NOT RUN':'НЕ ЗАПУЩЕН','No result saved yet':'Нет сохранённых результатов','ACTIVE PROJECT':'АКТИВНЫЙ ПРОЕКТ','DATA MODE':'РЕЖИМ ДАННЫХ','Illustrative':'Демонстрационный','TERRAIN DEM':'ЦИФРОВАЯ МОДЕЛЬ РЕЛЬЕФА','Not loaded':'Не загружена','DESIGN':'КОНФИГУРАЦИЯ','panels':'панелей','m shield':'м защиты','Workflow status':'Статус процесса','Shared project state across modules':'Общие данные проекта для всех модулей','Coordinates set; site datasets unavailable':'Координаты заданы; данные участка недоступны','PARTIAL':'ЧАСТИЧНО','Editable local 3D layout':'Редактируемая локальная 3D-схема','READY':'ГОТОВО','Latest results available':'Последние результаты доступны','Awaiting scenario run':'Ожидается запуск сценария','RUN':'ЗАПУСК','PENDING':'ОЖИДАНИЕ','Transparent grid search; not trained ML':'Прозрачный перебор; не обученная ML-модель','DEMO':'ДЕМО','Quick access':'Быстрый доступ','Continue the engineering workflow':'Продолжить инженерный процесс','Open module':'Открыть модуль','Evidence & limitations':'Данные и ограничения','No estimates presented as measured site data':'Оценки не выдаются за измерения','NASA MOLA topography is archived in PDS; Mars Trek provides map layers through OGC WMTS. A data adapter and local extraction pipeline are not yet connected in this MVP.':'Топография NASA MOLA хранится в PDS; Mars Trek предоставляет слои карт через OGC WMTS. Адаптер данных и локальный конвейер извлечения пока не подключены.','Energy, radiation and resource estimates use assumptions documented in the calculation module. No survival probability or mission readiness score is generated.':'Оценки энергии, радиации и ресурсов используют допущения из расчётного модуля. Вероятность выживания и готовность миссии не рассчитываются.',
    'Site reconnaissance':'Разведка участка','Coordinate workspace · data provenance shown per layer':'Координаты участка · источник данных указан для каждого слоя','Open NASA Mars Trek ↗':'Открыть NASA Mars Trek ↗','Mars regional map':'Региональная карта Марса','Click map to set illustrative coordinates · pan/zoom layer integration pending':'Нажмите на карту, чтобы задать демонстрационные координаты · панорамирование и слои пока не подключены','DEMO CANVAS':'ДЕМО-КАРТА','Elevation (illustrative)':'Высота (демо)','Surface imagery (not loaded)':'Снимки поверхности (не загружены)','Geology (not loaded)':'Геология (не загружена)','Slope (not loaded)':'Уклон (не загружен)','N 90° ↑ 0—360°E':'СЕВЕР ↑ 0—360°В','Mars Trek exposes map layers through OGC WMTS. No live tile/data service is connected in this MVP. MOLA elevation products are available from NASA PDS; current canvas is not a scientific basemap.':'Mars Trek публикует слои карт через OGC WMTS. В этой версии подключение к данным не настроено. Продукты высот MOLA доступны в NASA PDS; текущая карта не является научной основой.','Selected site':'Выбранный участок','NO DEM LOADED':'ЦМР НЕ ЗАГРУЖЕНА','Site label':'Название участка','Latitude · degrees':'Широта · градусы','Longitude · degrees east':'Долгота · градусы восточной','Set project coordinates':'Сохранить координаты проекта','Elevation':'Высота','Unavailable':'Недоступно','Slope / roughness':'Уклон / шероховатость','Soil properties':'Свойства грунта','Not measured here':'Не измерены','No measured site data is being fabricated. Coordinates are editable demo values; terrain suitability remains unassessed until a georeferenced dataset is loaded.':'Измеренные данные не подменяются вымышленными. Координаты демонстрационные; пригодность участка не оценена, поскольку геопривязанный набор данных не загружен.','Site assessment · data coverage':'Оценка участка · покрытие данными','Coverage and evidence state, not a suitability score':'Статус покрытия данными, не оценка пригодности','INDICATOR':'ПОКАЗАТЕЛЬ','VALUE':'ЗНАЧЕНИЕ','STATUS':'СТАТУС','PROVENANCE':'ИСТОЧНИК','USER INPUT':'ВВОД ПОЛЬЗОВАТЕЛЯ','Requires MOLA/DEM extraction':'Нужно извлечь данные MOLA/ЦМР','Geology / regolith':'Геология / реголит','No location-linked product loaded':'Нет набора данных для координат','Solar / radiation':'Солнце / радиация','No local environmental series':'Нет локальных временных рядов','UNAVAILABLE':'НЕДОСТУПНО',
    'Habitat configuration':'Конфигурация базы','Shared project design · drag modules on the ground plane':'Общий проект базы · перетаскивайте модули по плоскости','Reset layout':'Сбросить схему','Site-linked 3D layout preview':'3D-схема, связанная с участком','Local coordinate grid · simplified design visualization':'Локальная система координат · упрощённая визуализация','THREE.JS':'THREE.JS','+ Living':'+ Жилой модуль','+ Lab':'+ Лаборатория','+ Storage':'+ Хранилище','+ Corridor':'+ Коридор','↻ Rotate':'↻ Повернуть','− Remove':'− Удалить','Placement is relative to a flat local datum; no selected-site DEM has been loaded. Drag a module to reposition. Click to select.':'Размещение показано относительно ровной локальной плоскости; ЦМР участка не загружена. Перетащите модуль, чтобы переместить; нажмите, чтобы выбрать.','Mission parameters':'Параметры миссии','Changes update shared project state':'Изменения обновляют общие данные проекта','Crew size':'Размер экипажа','Regolith shielding · m (assumption)':'Защита реголитом · м (допущение)','Solar panels':'Солнечные панели','Battery capacity · kWh':'Ёмкость аккумулятора · кВт·ч','Module inventory':'Список модулей','Living module':'Жилой модуль','Research lab':'Исследовательская лаборатория','Storage':'Хранилище','Corridor':'Коридор','pressurized volume · demo geometry':'Герметичный объём · демо-геометрия','connecting segment · demo geometry':'Соединительный сегмент · демо-геометрия',
    'Scenario simulation':'Моделирование сценариев','Deterministic calculations from documented assumptions · not a validated physical model':'Детерминированный расчёт по указанным допущениям · не валидированная физическая модель','ILLUSTRATIVE ENGINE':'ДЕМОНСТРАЦИОННАЯ МОДЕЛЬ','Select scenario':'Выберите сценарий','Intensity is normalized 0—1; duration in hours':'Интенсивность нормирована 0—1; длительность в часах','Scenario intensity':'Интенсивность сценария','Duration · hours':'Длительность · часы','Run simulation':'Запустить моделирование','Dust storm':'Пылевая буря','Radiation event':'Радиационное событие','Temperature extremes':'Экстремальная температура','Power failure':'Отказ энергосистемы','Equipment failure':'Отказ оборудования','POWER GENERATION':'ВЫРАБОТКА ЭНЕРГИИ','POWER LOAD':'ПОТРЕБЛЕНИЕ ЭНЕРГИИ','NET BALANCE':'БАЛАНС','EQUIPMENT AVAILABLE':'ДОСТУПНО ОБОРУДОВАНИЯ','Modeled total':'Расчётная суммарная мощность','Crew + fixed loads':'Экипаж + базовые нагрузки','Static scenario estimate':'Статическая оценка сценария','Scenario factor':'Коэффициент сценария','Power balance comparison':'Сравнение энергобаланса','kW · generation and load assumptions':'кВт · допущения выработки и нагрузки','Findings':'Результаты','flags':'предупреждений','REVIEW':'ПРОВЕРИТЬ','No threshold flags in this simplified scenario':'Пороговых предупреждений в упрощённом сценарии нет','This is not proof of safety or mission readiness.':'Это не подтверждает безопасность или готовность миссии.','Dose estimate':'Оценка дозы','mSv over scenario (simplified attenuation model)':'мЗв за сценарий (упрощённая модель ослабления)','Battery autonomy':'Автономность аккумулятора','at the modeled deficit':'при расчётном дефиците','is not a radiation transport calculation.':'не является расчётом переноса радиации.','not a radiation transport calculation.':'не является расчётом переноса радиации.',
    'Configuration search':'Поиск конфигурации','Trade-off search over explicit assumptions · no trained prediction model connected':'Поиск компромиссов по явным допущениям · обученная модель прогнозирования не подключена','NOT ML':'НЕ ML','Optimization objective':'Целевая функция','Search bounds: 2–16 panels, 0.5–4.0 m shielding':'Диапазон поиска: 2–16 панелей, защита 0,5–4,0 м','Objective weighting':'Приоритет оптимизации','Balanced: panels + shielding':'Баланс: панели + защита','Minimize panel count (energy feasible)':'Минимизировать панели (при допустимой энергии)','Minimize shielding (dose constrained)':'Минимизировать защиту (с ограничением дозы)','Dust test':'Тест пылевой бури','Radiation test':'Тест радиации','Evaluate candidate configurations':'Оценить варианты конфигурации','A deterministic grid search is used. Candidate feasibility thresholds and model assumptions are illustrative; this is not machine learning or a validated engineering optimizer.':'Используется детерминированный перебор по сетке. Пороги и допущения демонстрационные; это не машинное обучение и не валидированный инженерный оптимизатор.','Current configuration':'Текущая конфигурация','Shared with Habitat Designer':'Общие данные с проектированием базы','Solar panels':'Солнечные панели','Regolith shielding':'Защита реголитом','Battery':'Аккумулятор','Run a candidate search to compare configuration trade-offs.':'Запустите поиск, чтобы сравнить компромиссы конфигураций.','Candidate result':'Результат поиска','Evaluated':'Проверено','candidate combinations. Baseline dust power margin was':'вариантов конфигурации. Исходный баланс энергии при буре:','Apply to Habitat Designer':'Применить в проектировании базы','No feasible candidates':'Подходящих вариантов не найдено','Under current assumed thresholds and search bounds.':'При текущих демонстрационных порогах и диапазонах поиска.',
    'Water':'Вода','Oxygen':'Кислород','Food':'Пища','crew':'чел.',
    'Project saved in this browser.':'Проект сохранён в этом браузере.','Project name updated.':'Название проекта обновлено.','Project name':'Название проекта'
  },
  kk: {
    'WORKSPACE':'ЖҰМЫС КЕҢІСТІГІ','Dashboard':'Басқару панелі','Terrain Analysis':'Жер бедерін талдау','Habitat Designer':'База жобалау','Stress Testing':'Стресс-тестілеу','AI Optimization':'AI оңтайландыру','LOCAL DEMO MODE':'ЖЕРГІЛІКТІ ДЕМО РЕЖИМІ','Engineering estimates are illustrative, not mission-certified.':'Инженерлік бағалар демонстрациялық, миссияға сертификатталмаған.','Save project':'Жобаны сақтау','DEMONSTRATION DATA':'ДЕМОНСТРАЦИЯЛЫҚ ДЕРЕКТЕР','LANGUAGE':'ТІЛ','Language':'Тіл','Mission overview':'Миссия шолуы','Terrain analysis':'Жер бедерін талдау','Habitat designer':'База жобалау','Stress testing':'Стресс-тестілеу','AI optimization':'AI оңтайландыру','SITE':'АУМАҚ','Location:':'Орналасуы:','Coordinates:':'Координаттары:','Terrain:':'Жер бедері:','HABITAT CONFIGURATION':'БАЗА КОНФИГУРАЦИЯСЫ','Crew:':'Экипаж:','Components:':'Модульдер:','Solar panels:':'Күн панельдері:','Regolith shielding assumption:':'Реголит қорғанысының болжамы:','Battery:':'Аккумулятор:','STRESS TEST':'СТРЕСС-ТЕСТ','No simulation run.':'Модельдеу іске қосылмады.','OPTIMIZATION':'ОҢТАЙЛАНДЫРУ','No candidate search run.':'Нұсқаларды іздеу іске қосылмады.','No live terrain data is connected.':'Нақты жер бедері деректері қосылмаған.','not_run':'іске қосылмаған','dust':'шаңды дауыл','radiation':'радиация','temperature':'температура','power':'энергия','equipment':'жабдық',
    'CURRENT SITE':'АҒЫМДАҒЫ АУМАҚ','CREW / HABITAT':'ЭКИПАЖ / БАЗА','BASELINE POWER MARGIN':'ЭНЕРГИЯ ТЕҢГЕРІМІ','LATEST STRESS RUN':'СОҢҒЫ СТРЕСС-ТЕСТ','crew':'адам','configured components':'жобадағы құрамдас бөлік','Illustrative panel/load assumptions':'Панель мен жүктеменің демонстрациялық параметрлері','NOT RUN':'ІСКЕ ҚОСЫЛМАҒАН','No result saved yet':'Сақталған нәтиже жоқ','ACTIVE PROJECT':'БЕЛСЕНДІ ЖОБА','DATA MODE':'ДЕРЕК РЕЖИМІ','Illustrative':'Демонстрациялық','TERRAIN DEM':'ЖЕР БЕДЕРІНІҢ САНДЫҚ МОДЕЛІ','Not loaded':'Жүктелмеген','DESIGN':'КОНФИГУРАЦИЯ','panels':'панель','m shield':'м қорғаныс','Workflow status':'Жұмыс барысының күйі','Shared project state across modules':'Барлық модульдердегі ортақ жоба деректері','Coordinates set; site datasets unavailable':'Координаттар берілген; аумақ деректері жоқ','PARTIAL':'ІШІНАРА','Editable local 3D layout':'Өңделетін жергілікті 3D жоспар','READY':'ДАЙЫН','Latest results available':'Соңғы нәтижелер бар','Awaiting scenario run':'Сценарийді іске қосу күтілуде','RUN':'ІСКЕ ҚОСЫЛДЫ','PENDING':'КҮТУДЕ','Transparent grid search; not trained ML':'Ашық торлық іздеу; үйретілген ML емес','DEMO':'ДЕМО','Quick access':'Жылдам өту','Continue the engineering workflow':'Инженерлік жұмысты жалғастыру','Open module':'Модульді ашу','Evidence & limitations':'Деректер мен шектеулер','No estimates presented as measured site data':'Есептер өлшенген дерек ретінде көрсетілмейді','NASA MOLA topography is archived in PDS; Mars Trek provides map layers through OGC WMTS. A data adapter and local extraction pipeline are not yet connected in this MVP.':'NASA MOLA топографиясы PDS жүйесінде сақталады; Mars Trek OGC WMTS арқылы карта қабаттарын береді. Бұл MVP-де дерек адаптері мен өңдеу құбыры қосылмаған.','Energy, radiation and resource estimates use assumptions documented in the calculation module. No survival probability or mission readiness score is generated.':'Энергия, радиация және ресурс бағалары есеп модуліндегі болжамдарға сүйенеді. Тірі қалу ықтималдығы немесе миссия дайындығы есептелмейді.',
    'Site reconnaissance':'Аумақты барлау','Coordinate workspace · data provenance shown per layer':'Аумақ координаттары · әр қабаттың дерек көзі көрсетіледі','Open NASA Mars Trek ↗':'NASA Mars Trek ашу ↗','Mars regional map':'Марстың аймақтық картасы','Click map to set illustrative coordinates · pan/zoom layer integration pending':'Демонстрациялық координат қою үшін картаны басыңыз · жылжыту/масштабтау және қабаттар қосылмаған','DEMO CANVAS':'ДЕМО КАРТА','Elevation (illustrative)':'Биіктік (демо)','Surface imagery (not loaded)':'Беткі сурет (жүктелмеген)','Geology (not loaded)':'Геология (жүктелмеген)','Slope (not loaded)':'Еңіс (жүктелмеген)','N 90° ↑ 0—360°E':'СОЛТҮСТІК ↑ 0—360° Ш','Mars Trek exposes map layers through OGC WMTS. No live tile/data service is connected in this MVP. MOLA elevation products are available from NASA PDS; current canvas is not a scientific basemap.':'Mars Trek карта қабаттарын OGC WMTS арқылы ұсынады. Бұл MVP нақты карта деректеріне қосылмаған. MOLA биіктік деректері NASA PDS жүйесінде бар; қазіргі карта ғылыми негіз емес.','Selected site':'Таңдалған аумақ','NO DEM LOADED':'ЦСМ ЖҮКТЕЛМЕГЕН','Site label':'Аумақ атауы','Latitude · degrees':'Ендік · градус','Longitude · degrees east':'Шығыс бойлық · градус','Set project coordinates':'Жоба координаттарын сақтау','Elevation':'Биіктік','Unavailable':'Қолжетімсіз','Slope / roughness':'Еңіс / кедір-бұдырлық','Soil properties':'Топырақ қасиеттері','Not measured here':'Мұнда өлшенбеген','No measured site data is being fabricated. Coordinates are editable demo values; terrain suitability remains unassessed until a georeferenced dataset is loaded.':'Өлшенген аумақ деректері ойдан шығарылмайды. Координаттар — демо мәндер; географиялық деректер жүктелмейінше жарамдылық бағаланбайды.','Site assessment · data coverage':'Аумақ бағасы · дерек қамтуы','Coverage and evidence state, not a suitability score':'Дерек қамту күйі, жарамдылық ұпайы емес','INDICATOR':'КӨРСЕТКІШ','VALUE':'МӘН','STATUS':'КҮЙІ','PROVENANCE':'ДЕРЕК КӨЗІ','USER INPUT':'ПАЙДАЛАНУШЫ ЕНГІЗГЕН','Requires MOLA/DEM extraction':'MOLA/ЦСМ деректерін алу қажет','Geology / regolith':'Геология / реголит','No location-linked product loaded':'Аумаққа қатысты дерек жүктелмеген','Solar / radiation':'Күн / радиация','No local environmental series':'Жергілікті орта деректері жоқ','UNAVAILABLE':'ҚОЛЖЕТІМСІЗ',
    'Habitat configuration':'База конфигурациясы','Shared project design · drag modules on the ground plane':'Ортақ база жобасы · модульдерді жазықтықта сүйреңіз','Reset layout':'Жоспарды қалпына келтіру','Site-linked 3D layout preview':'Аумаққа байланысқан 3D жоспар','Local coordinate grid · simplified design visualization':'Жергілікті координат торы · жеңілдетілген жоба көрінісі','THREE.JS':'THREE.JS','+ Living':'+ Тұрғын модуль','+ Lab':'+ Зертхана','+ Storage':'+ Қойма','+ Corridor':'+ Дәліз','↻ Rotate':'↻ Бұру','− Remove':'− Жою','Placement is relative to a flat local datum; no selected-site DEM has been loaded. Drag a module to reposition. Click to select.':'Орналасу тегіс жергілікті жазықтықта көрсетіледі; аумақ ЦСМ жүктелмеген. Жылжыту үшін сүйреңіз, таңдау үшін басыңыз.','Mission parameters':'Миссия параметрлері','Changes update shared project state':'Өзгерістер ортақ жоба деректерін жаңартады','Crew size':'Экипаж саны','Regolith shielding · m (assumption)':'Реголит қорғанысы · м (болжам)','Solar panels':'Күн панельдері','Battery capacity · kWh':'Аккумулятор сыйымдылығы · кВт·сағ','Module inventory':'Модуль тізімі','Living module':'Тұрғын модуль','Research lab':'Зерттеу зертханасы','Storage':'Қойма','Corridor':'Дәліз','pressurized volume · demo geometry':'Қысымды көлем · демо геометрия','connecting segment · demo geometry':'Жалғау бөлігі · демо геометрия',
    'Scenario simulation':'Сценарийді модельдеу','Deterministic calculations from documented assumptions · not a validated physical model':'Көрсетілген болжамдар бойынша детерминдік есеп · тексерілген физикалық модель емес','ILLUSTRATIVE ENGINE':'ДЕМО МОДЕЛЬ','Select scenario':'Сценарийді таңдаңыз','Intensity is normalized 0—1; duration in hours':'Қарқындылық 0—1; ұзақтығы сағатпен','Scenario intensity':'Сценарий қарқындылығы','Duration · hours':'Ұзақтығы · сағат','Run simulation':'Модельдеуді іске қосу','Dust storm':'Шаңды дауыл','Radiation event':'Радиациялық оқиға','Temperature extremes':'Температура шектері','Power failure':'Энергия жүйесінің істен шығуы','Equipment failure':'Жабдықтың істен шығуы','POWER GENERATION':'ЭНЕРГИЯ ӨНДІРУ','POWER LOAD':'ЭНЕРГИЯ ЖҮКТЕМЕСІ','NET BALANCE':'ТАЗА ТЕҢГЕРІМ','EQUIPMENT AVAILABLE':'ЖАБДЫҚ ҚОЛЖЕТІМДІ','Modeled total':'Есептелген жалпы қуат','Crew + fixed loads':'Экипаж + тұрақты жүктеме','Static scenario estimate':'Сценарийдің статикалық бағасы','Scenario factor':'Сценарий коэффициенті','Power balance comparison':'Энергия теңгерімін салыстыру','kW · generation and load assumptions':'кВт · өндіру мен жүктеме болжамы','Findings':'Нәтижелер','flags':'ескерту','REVIEW':'ТЕКСЕРУ','No threshold flags in this simplified scenario':'Бұл жеңілдетілген сценарийде шектік ескерту жоқ','This is not proof of safety or mission readiness.':'Бұл қауіпсіздік немесе миссия дайындығын дәлелдемейді.','Dose estimate':'Доза бағасы','mSv over scenario (simplified attenuation model)':'сценарийдегі мЗв (жеңілдетілген әлсіреу моделі)','Battery autonomy':'Аккумулятор автономдылығы','at the modeled deficit':'есептелген тапшылықта','is not a radiation transport calculation.':'радиацияның таралу есебі емес.','not a radiation transport calculation.':'радиацияның таралу есебі емес.',
    'Configuration search':'Конфигурация іздеу','Trade-off search over explicit assumptions · no trained prediction model connected':'Ашық болжамдар негізіндегі ымыра іздеуі · үйретілген модель қосылмаған','NOT ML':'ML ЕМЕС','Optimization objective':'Оңтайландыру мақсаты','Search bounds: 2–16 panels, 0.5–4.0 m shielding':'Іздеу шегі: 2–16 панель, 0,5–4,0 м қорғаныс','Objective weighting':'Оңтайландыру басымдығы','Balanced: panels + shielding':'Теңгерімді: панель + қорғаныс','Minimize panel count (energy feasible)':'Панель санын азайту (энергия жеткілікті)','Minimize shielding (dose constrained)':'Қорғанысты азайту (доза шектеуі)','Evaluate candidate configurations':'Конфигурация нұсқаларын бағалау','A deterministic grid search is used. Candidate feasibility thresholds and model assumptions are illustrative; this is not machine learning or a validated engineering optimizer.':'Детерминдік торлық іздеу қолданылады. Шектер мен болжамдар демонстрациялық; бұл машиналық оқыту да, тексерілген инженерлік оңтайландырғыш та емес.','Current configuration':'Ағымдағы конфигурация','Shared with Habitat Designer':'База жобасымен ортақ','Solar panels':'Күн панельдері','Regolith shielding':'Реголит қорғанысы','Battery':'Аккумулятор','Run a candidate search to compare configuration trade-offs.':'Конфигурация ымыраларын салыстыру үшін іздеуді іске қосыңыз.','Candidate result':'Іздеу нәтижесі','Evaluated':'Бағаланды','candidate combinations. Baseline dust power margin was':'конфигурация. Шаңды дауылдағы бастапқы энергия теңгерімі:','Apply to Habitat Designer':'База жобасына қолдану','No feasible candidates':'Сәйкес нұсқа табылмады','Under current assumed thresholds and search bounds.':'Ағымдағы болжамды шектер мен іздеу аумағында.',
    'Water':'Су','Oxygen':'Оттегі','Food':'Азық','crew':'адам',
    'Project saved in this browser.':'Жоба осы браузерде сақталды.','Project name updated.':'Жоба атауы жаңартылды.','Project name':'Жоба атауы'
  }
};
Object.assign(words.ru, {
  'm shield':'м защиты','m':'м'
});
Object.assign(words.kk, {
  'm shield':'м қорғаныс','m':'м'
});
Object.assign(words.ru, {
  'QYZYL / MISSION CONTROL':'QYZYL / ЦЕНТР УПРАВЛЕНИЯ',
  'DEMO DATA':'ДЕМО-ДАННЫЕ',
  'Crew Capacity':'Вместимость экипажа',
  'Energy Status':'Статус энергии',
  'Water Reserves':'Запасы воды',
  'Oxygen Reserves':'Запасы кислорода',
  'Radiation Protection':'Радиационная защита',
  'System Health':'Состояние систем',
  'SYSTEM HEALTH':'СОСТОЯНИЕ СИСТЕМ',
  '3D BASE OVERVIEW':'3D-ОБЗОР БАЗЫ',
  'ENERGY ANALYTICS':'АНАЛИТИКА ЭНЕРГИИ',
  'AI INSIGHTS':'РЕКОМЕНДАЦИИ ИИ',
  'MISSION ACTIVITY':'АКТИВНОСТЬ МИССИИ',
  'Demo Recommendation':'Демо-рекомендация',
  'Life Support':'Жизнеобеспечение',
  'Power System':'Энергосистема',
  'Communication':'Связь',
  'Radiation Shielding':'Радиационная защита',
  'Water Recycling':'Переработка воды',
  'Thermal Control':'Термоконтроль',
  'Normal':'Норма',
  'Warning':'Внимание',
  'Critical':'Критично',
  'Unknown':'Неизвестно',
  'Открыть AI Optimization':'Открыть ИИ-оптимизацию'
});
Object.assign(words.kk, {
  'QYZYL / MISSION CONTROL':'QYZYL / БАСҚАРУ ОРТАЛЫҒЫ',
  'DEMO DATA':'ДЕМО-ДЕРЕКТЕР',
  'Crew Capacity':'Экипаж сыйымдылығы',
  'Energy Status':'Энергия күйі',
  'Water Reserves':'Су қоры',
  'Oxygen Reserves':'Оттегі қоры',
  'Radiation Protection':'Радиациялық қорғаныс',
  'System Health':'Жүйе күйі',
  'SYSTEM HEALTH':'ЖҮЙЕ КҮЙІ',
  '3D BASE OVERVIEW':'БАЗАНЫҢ 3D ШОЛУЫ',
  'ENERGY ANALYTICS':'ЭНЕРГИЯ ТАЛДАУЫ',
  'AI INSIGHTS':'AI ҰСЫНЫСТАРЫ',
  'MISSION ACTIVITY':'МИССИЯ БЕЛСЕНДІЛІГІ',
  'Demo Recommendation':'Демо-ұсыныс',
  'Life Support':'Тіршілікті қамтамасыз ету',
  'Power System':'Энергия жүйесі',
  'Communication':'Байланыс',
  'Radiation Shielding':'Радиациялық қорғаныс',
  'Water Recycling':'Суды қайта өңдеу',
  'Thermal Control':'Термобақылау',
  'Normal':'Қалыпты',
  'Warning':'Ескерту',
  'Critical':'Сыни',
  'Unknown':'Белгісіз',
  'Открыть AI Optimization':'AI оңтайландыруды ашу',
  'Вращение камеры и zoom · клик по модулю покажет параметры':'Камераны бұру және zoom · модульді бассаңыз параметрлері шығады',
  'Мониторинг подсистем по данным проекта':'Жоба деректері бойынша жүйелер мониторингі',
  'Суточный профиль: производство / потребление / заряд батареи':'Тәуліктік профиль: өндіріс / тұтыну / батарея заряды',
  'Анализ конфигурации и рекомендации':'Конфигурацияны талдау және ұсыныстар',
  'Последние события, тесты и изменения конфигурации':'Соңғы оқиғалар, тесттер және конфигурация өзгерістері',
  'Критических проблем по текущим допущениям не выявлено.':'Ағымдағы болжамдар бойынша сыни мәселелер анықталған жоқ.',
  'История событий пуста. Сохраните базу или запустите стресс-тест.':'Оқиғалар тарихы бос. Базаны сақтаңыз немесе стресс-тестті іске қосыңыз.',
  'ТЕКУЩАЯ':'АҒЫМДАҒЫ',
  'РЕКОМЕНДУЕМАЯ':'ҰСЫНЫЛАТЫН',
  'жилых модулей':'тұрғын модуль',
  'панелей · нагрузка':'панель · жүктеме',
  'м реголита':'м реголит',
  'Ослабление по упрощённой модели':'Жеңілдетілген модель бойынша әлсіреу',
  'Часть подсистем без датчиков (Unknown)':'Кейбір жүйелерде датчиктер жоқ (Unknown)',
  'Моделирование сценариев':'Сценарийлерді модельдеу',
  'Интерактивная проверка устойчивости сохраненной 3D-базы · демо-модель':'Сақталған 3D базаның тұрақтылығын интерактивті тексеру · демо-модель',
  'Выберите сценарий':'Сценарийді таңдаңыз',
  'Интенсивность от 10% до 100%; длительность в часах':'Қарқындылық 10%-дан 100%-ға дейін; ұзақтығы сағатпен',
  'Пылевая буря':'Шаңды дауыл',
  'Радиационное событие':'Радиациялық оқиға',
  'Экстремальная температура':'Экстремалды температура',
  'Отказ энергосистемы':'Энергия жүйесінің істен шығуы',
  'Отказ оборудования':'Жабдықтың істен шығуы',
  'Интенсивность сценария':'Сценарий қарқындылығы',
  'Длительность · часы':'Ұзақтығы · сағат',
  'Количество людей (экипаж)':'Адам саны (экипаж)',
  'Режим энергосбережения (авто-отключение второстепенных модулей)':'Энергия үнемдеу режимі (қосалқы модульдерді автоматты өшіру)',
  'Второе событие:':'Екінші оқиға:',
  'Нет':'Жоқ',
  'Запустить моделирование':'Модельдеуді іске қосу',
  'Таймлайн (Play)':'Таймлайн (Play)',
  '3D-симуляция сохранённой базы':'Сақталған базаның 3D симуляциясы',
  'Реакция базы на выбранный сценарий в реальном времени':'Таңдалған сценарийге базаның нақты уақыттағы реакциясы',
  'Таймлайн и заряд батареи':'Таймлайн және батарея заряды',
  'Интенсивность 2-го события':'2-оқиға қарқындылығы',
  'Длительность 2-го события · часы':'2-оқиға ұзақтығы · сағат',
  'чел.':'адам',
  'Academy':'Академия',
  'Учебные миссии':'Оқу миссиялары',
  'Как проходит миссия':'Миссия қалай өтеді',
  'Проверить решение':'Шешімді тексеру',
  'Начать миссию →':'Миссияны бастау →',
  'Сертификат':'Сертификат',
  'Режим ученика':'Оқушы режимі',
  'Кабинет учителя':'Мұғалім кабинеті',
  'Код класса':'Сынып коды',
  'Проверка знаний':'Білімді тексеру',
  'Случайная выборка: 3 из 9 вопросов · варианты перемешаны':'Кездейсоқ таңдау: 9 сұрақтың 3-еуі · нұсқалар араластырылған',
  'Пересдать тест (новые вопросы)':'Тестті қайта тапсыру (жаңа сұрақтар)',
  'Выбраны 3 новых случайных вопроса':'3 жаңа кездейсоқ сұрақ таңдалды',
  'Зафиксировать результат':'Нәтижені бекіту',
  'Отменить миссию':'Миссиядан бас тарту',
  'Результат проверки':'Тексеру нәтижесі',
  'Условия миссии':'Миссия шарттары',
  'Теория':'Теория',
  'Верно!':'Дұрыс!',
  'Неверно.':'Қате.',
  'Ответь на все вопросы теста, чтобы увидеть итоговый балл.':'Қорытынды балды көру үшін тесттің барлық сұрақтарына жауап беріңіз.',
  'Эволюционная оптимизация (Генетический алгоритм)':'Эволюциялық оңтайландыру (Генетикалық алгоритм)',
  'Минимум массы':'Масса минимумы',
  'Экономия топлива по формуле Циолковского':'Циолковский формуласы бойынша отын үнемдеу',
  'Максимум защиты':'Қорғаныс максимумы',
  'Максимальная выживаемость и экранирование':'Максималды төзімділік және экрандау',
  'Баланс (Парето)':'Теңгерім (Парето)',
  'Компромисс массы и безопасности':'Масса мен қауіпсіздік ымырасы',
  'Стресс-сценарий':'Стресс-сценарий',
  'Длительность':'Ұзақтығы',
  'Запустить эволюцию':'Эволюцияны бастау',
  'Эволюция поколений…':'Ұрпақтар эволюциясы…',
  'Сходимость поколений':'Ұрпақтардың жинақталуы',
  'Парето-фронт: масса и выживаемость':'Парето-фронт: масса және төзімділік',
  'Моя база vs Решение ИИ':'Менің базам vs ЖИ шешімі',
  'Почему ИИ выбрал именно так':'ЖИ неге дәл осылай таңдады',
  'Применить в 3D-конструктор →':'3D-конструкторға қолдану →',
  'Состав модулей':'Модульдер құрамы',
  'Масса базы':'База массасы',
  'Энергобаланс':'Энергия теңгерімі',
  'Автономность батарей':'Батарея автономдылығы',
  'Доза радиации':'Радиация дозасы',
  'Выживаемость':'Төзімділік',
  'Открыть 3D-конструктор':'3D-конструкторды ашу',
  'ПОКАЗАТЕЛЬ':'КӨРСЕТКІШ',
  'МОЯ БАЗА':'МЕНІҢ БАЗАМ',
  'РЕШЕНИЕ ИИ':'ЖИ ШЕШІМІ',
  'ДЕЛЬТА':'АЙЫРМА',
  'Ядерный реактор':'Реактор',
  'Реактор':'Реактор',
  'Второе событие':'Екінші оқиға',
  'Интенсивность второго события':'Екінші оқиға қарқындылығы',
  'Интенсивность':'Қарқындылық',
  'AI-наставник':'AI-тәлімгер',
  'Экипаж':'Экипаж',
  'Солнечная вспышка':'Күн жарқылы',
  'Экстремальный холод':'Қатты аяз'
});
Object.assign(words.ru, {
  'Academy':'Академия'
});
words.en = {
  'Учебные миссии':'Learning Missions',
  'Как проходит миссия':'How a Mission Works',
  'Проверить решение':'Check Solution',
  'Начать миссию →':'Start Mission →',
  'Сертификат':'Certificate',
  'Режим ученика':'Student Mode',
  'Кабинет учителя':'Teacher Dashboard',
  'Код класса':'Class Code',
  'Проверка знаний':'Knowledge Check',
  'Случайная выборка: 3 из 9 вопросов · варианты перемешаны':'Random draw: 3 of 9 questions · shuffled options',
  'Пересдать тест (новые вопросы)':'Retake Quiz (New Questions)',
  'Выбраны 3 новых случайных вопроса':'3 new random questions selected',
  'Зафиксировать результат':'Save Result',
  'Отменить миссию':'Cancel Mission',
  'Результат проверки':'Evaluation Result',
  'Условия миссии':'Mission Brief',
  'Теория':'Theory',
  'Верно!':'Correct!',
  'Неверно.':'Incorrect.',
  'Ответь на все вопросы теста, чтобы увидеть итоговый балл.':'Answer all quiz questions to see your final score.',
  'Эволюционная оптимизация (Генетический алгоритм)':'Evolutionary Optimization (Genetic Algorithm)',
  'Минимум массы':'Minimum Mass',
  'Экономия топлива по формуле Циолковского':'Fuel savings via Tsiolkovsky equation',
  'Максимум защиты':'Maximum Protection',
  'Максимальная выживаемость и экранирование':'Peak survival & radiation shielding',
  'Баланс (Парето)':'Balanced (Pareto)',
  'Компромисс массы и безопасности':'Mass vs safety trade-off',
  'Стресс-сценарий':'Stress Scenario',
  'Длительность':'Duration',
  'Запустить эволюцию':'Run Evolution',
  'Эволюция поколений…':'Evolving generations…',
  'Сходимость поколений':'Generation Convergence',
  'Парето-фронт: масса и выживаемость':'Pareto Front: Mass vs Survival',
  'Моя база vs Решение ИИ':'My Base vs AI Solution',
  'Почему ИИ выбрал именно так':'Why AI Chose This Design',
  'Применить в 3D-конструктор →':'Apply to 3D Habitat Designer →',
  'Состав модулей':'Module Composition',
  'Масса базы':'Base Mass',
  'Энергобаланс':'Power Balance',
  'Автономность батарей':'Battery Autonomy',
  'Доза радиации':'Radiation Dose',
  'Выживаемость':'Survival Score',
  'Открыть 3D-конструктор':'Open 3D Designer',
  'ПОКАЗАТЕЛЬ':'METRIC',
  'МОЯ БАЗА':'MY BASE',
  'РЕШЕНИЕ ИИ':'AI SOLUTION',
  'ДЕЛЬТА':'DELTA',
  'Ядерный реактор':'Reactor',
  'Реактор':'Reactor',
  'Второе событие':'Second Event',
  'Интенсивность второго события':'Second Event Intensity',
  'Интенсивность':'Intensity',
  'AI-наставник':'AI Mentor',
  'Экипаж':'Crew',
  'Нет':'None',
  'Пылевая буря':'Dust Storm',
  'Солнечная вспышка':'Solar Flare',
  'Экстремальный холод':'Extreme Cold',
  'Отказ энергосистемы':'Power Failure',
  'Отказ оборудования':'Equipment Failure'
};
let language = localStorage.getItem('aresplan-language') || 'ru';
export function getLanguage() { return language; }
export function setLanguage(locale) { language = ['ru','kk','en'].includes(locale) ? locale : 'en'; localStorage.setItem('aresplan-language',language); document.documentElement.lang=language==='kk'?'kk':language; }
export function translateText(value, locale = language) {
  const dict = words[locale];
  if (!dict) return value;
  if (dict[value]) return dict[value];
  let result = value;
  for (const [source, target] of Object.entries(dict).sort((a,b)=>b[0].length-a[0].length)) {
    if (source.length < 4 || source === value) continue;
    result = result.replaceAll(source, target);
  }
  return result;
}
export function applyTranslations(root = document.body, locale = language) {
  root.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n;
    el.textContent = locale === 'en' ? key : translateText(key, locale);
  });
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const raw = node.nodeValue;
    if (!raw || !raw.trim()) continue;
    if (node.__origText === undefined) node.__origText = raw;
    node.nodeValue = translateText(node.__origText, locale);
  }
  root.querySelectorAll('[aria-label]').forEach(el => {
    if (el.dataset.origAria === undefined) el.dataset.origAria = el.getAttribute('aria-label');
    const base = el.dataset.origAria;
    el.setAttribute('aria-label', translateText(base, locale));
  });
}
