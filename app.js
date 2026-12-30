/**
 * БИП + НОВА — живой напарник и логопед для Амира (подготовка к школе, ~5–6 лет)
 */
const defaultState = {
    stars: 0,
    geminiKey: '',
    geminiModel: '',
    completedMissions: 0,
    battery: 100,
    lastHolidayYear: 0,
    sleepUntil: 0,
    chatTurns: 0
};
let userState = Object.assign({}, defaultState, JSON.parse(localStorage.getItem('bip_amir_state') || '{}'));
let isSleeping = false;
let sleepTick = null;
let recognition = null;
let isListening = false;
let chatHistory = [];
let audioCtx = null;
let holdTimer = null;

function saveState() {
    localStorage.setItem('bip_amir_state', JSON.stringify(userState));
    updateUI();
}

function getRank(stars) {
    if (stars < 15) return { id: 1, title: 'Искра ✨', next: 15, stage: 'дыхание, губки, звуки А-О-У, счёт 1–5' };
    if (stars < 40) return { id: 2, title: 'Комета 🌠', next: 40, stage: 'гимнастика язычка, слоги, счёт до 10' };
    if (stars < 80) return { id: 3, title: 'Мотор 🛠️', next: 80, stage: 'звуки Р, Ш, Ж, целые слова, связная речь' };
    return { id: 4, title: 'Орбита 🌌', next: 150, stage: 'чтение слов, счёт до 20, английские позывные' };
}

function $(id) { return document.getElementById(id); }

function updateUI() {
    const rank = getRank(userState.stars);
    const starCount = $('starCount');
    if (starCount) starCount.innerText = String(userState.stars);
    const levelBadge = $('levelBadge');
    if (levelBadge) {
        levelBadge.innerText = rank.title;
        levelBadge.title = rank.stage;
    }
    const batPct = $('batteryPercent');
    const batBadge = $('batteryBadge');
    if (batPct) batPct.innerText = String(userState.battery);
    if (batBadge) batBadge.style.color = userState.battery > 20 ? '#10b981' : '#ef4444';
    document.querySelectorAll('.ship-bar').forEach((bar) => {
        const percent = Math.min(100, Math.floor((userState.stars / rank.next) * 100));
        bar.style.width = percent + '%';
    });
}

function getCurrentHoliday() {
    const now = new Date();
    const month = now.getMonth();
    const day = now.getDate();
    if (month === 10 && day === 30) return { type: 'birthday', age: now.getFullYear() - 2020 };
    if (month === 0 && day === 1) return { type: 'newyear' };
    return null;
}

function checkHolidays() {
    const holiday = getCurrentHoliday();
    if (!holiday) return;
    const currentYear = new Date().getFullYear();
    if (userState.lastHolidayYear === currentYear) return;
    if (holiday.type === 'birthday') {
        userState.stars += 10;
        userState.lastHolidayYear = currentYear;
        saveState();
        setTimeout(() => {
            playSound('win');
            setEmotion('happy');
            speakRobot('Ура, день торта! Тебе ' + holiday.age + '! Нова крутит хвостом-кометой. Держи 10 звёзд в трюм.');
        }, 1000);
    } else if (holiday.type === 'newyear') {
        userState.stars += 5;
        userState.lastHolidayYear = currentYear;
        saveState();
        setTimeout(() => {
            playSound('win');
            setEmotion('happy');
            speakRobot('Первое января! Новый год, новые болтики. Пять праздничных звёзд тебе в карман.');
        }, 1000);
    }
}

const AudioCtx = window.AudioContext || window.webkitAudioContext;
function playSound(type) {
    try {
        if (!audioCtx) audioCtx = new AudioCtx();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        const now = audioCtx.currentTime;
        if (type === 'click') {
            osc.frequency.setValueAtTime(600, now);
            osc.frequency.exponentialRampToValueAtTime(1200, now + 0.08);
            gain.gain.setValueAtTime(0.15, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.08);
            osc.start(now);
            osc.stop(now + 0.08);
        } else if (type === 'win') {
            [523.25, 659.25, 783.99, 1046.50].forEach((freq, i) => {
                const o = audioCtx.createOscillator();
                const g = audioCtx.createGain();
                o.connect(g);
                g.connect(audioCtx.destination);
                o.frequency.value = freq;
                g.gain.setValueAtTime(0.1, now + (i * 0.08));
                g.gain.linearRampToValueAtTime(0.01, now + (i * 0.08) + 0.25);
                o.start(now + (i * 0.08));
                o.stop(now + (i * 0.08) + 0.25);
            });
            if (window.confetti) {
                window.confetti({ particleCount: 40, spread: 60, origin: { y: 0.7 } });
            }
        } else if (type === 'bark') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(700, now);
            osc.frequency.exponentialRampToValueAtTime(1100, now + 0.1);
            gain.gain.setValueAtTime(0.12, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.1);
            osc.start(now);
            osc.stop(now + 0.1);
        } else if (type === 'sweep') {
            // Тихий шуршащий звук для смахивания плохих слов / пыли
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(300, now);
            osc.frequency.exponentialRampToValueAtTime(150, now + 0.2);
            gain.gain.setValueAtTime(0.08, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.2);
            osc.start(now);
            osc.stop(now + 0.2);
        }
    } catch (e) {
        console.warn('Muted audio', e);
    }
}

function formatMmSs(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ':' + String(r).padStart(2, '0');
}

function enterSleep() {
    isSleeping = true;
    setEmotion('sleep');
    const overlay = $('sleepOverlay');
    if (overlay) overlay.hidden = false;
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (recognition) try { recognition.abort(); } catch (e) {}
    const gameArea = $('gameArea');
    if (gameArea) gameArea.innerHTML = '';
    speakRobot('Ой… искра тускнеет. Я свернусь на 10 минут. Можно потянуться или просто подождать — я сам проснусь.');
    if (sleepTick) clearInterval(sleepTick);
    sleepTick = setInterval(refreshSleepUI, 500);
    refreshSleepUI();
}

function wakeUp(silent) {
    isSleeping = false;
    userState.battery = 100;
    userState.sleepUntil = 0;
    saveState();
    const overlay = $('sleepOverlay');
    if (overlay) overlay.hidden = true;
    if (sleepTick) {
        clearInterval(sleepTick);
        sleepTick = null;
    }
    setEmotion('happy');
    if (!silent) speakRobot('Фыр-р-р. Я как новый. Нова уже виляет хвостом-кометой. Поболтать или полетели?');
}

function refreshSleepUI() {
    const left = (userState.sleepUntil || 0) - Date.now();
    const timer = $('sleepTimer');
    if (timer) timer.innerText = formatMmSs(left);
    if (left <= 0) wakeUp(false);
}

function checkSleepOnLoad() {
    if (userState.sleepUntil && Date.now() < userState.sleepUntil) {
        userState.battery = 0;
        enterSleep();
        return;
    }
    if (userState.sleepUntil && Date.now() >= userState.sleepUntil) {
        wakeUp(true);
        setEmotion('normal');
        return;
    }
    if (userState.battery <= 0) {
        userState.sleepUntil = Date.now() + 10 * 60 * 1000;
        saveState();
        enterSleep();
    }
}

function drainBattery() {
    if (isSleeping) return;
    if (document.hidden) return;
    if (userState.battery > 0) {
        userState.battery = Math.max(0, userState.battery - 5);
        if (userState.battery <= 0) {
            userState.battery = 0;
            userState.sleepUntil = Date.now() + 10 * 60 * 1000;
            saveState();
            enterSleep();
            return;
        }
        saveState();
    }
}

function setEmotion(type) {
    const robotScreen = $('robotScreen');
    const eyes = document.querySelectorAll('.eye');
    const cheeks = document.querySelectorAll('.cheek');
    const nova = $('nova');
    eyes.forEach((e) => { e.className = 'eye'; });
    cheeks.forEach((c) => c.classList.remove('show'));
    if (robotScreen) robotScreen.className = 'robot-screen';
    if (nova) nova.classList.remove('nova-happy', 'nova-sleep', 'nova-listen');

    if (type === 'happy') {
        eyes.forEach((e) => e.classList.add('happy'));
        cheeks.forEach((c) => c.classList.add('show'));
        if (robotScreen) robotScreen.classList.add('jump');
        if (nova) nova.classList.add('nova-happy');
    } else if (type === 'think') {
        eyes.forEach((e) => e.classList.add('think'));
    } else if (type === 'listen') {
        if (robotScreen) robotScreen.classList.add('listen');
        if (nova) nova.classList.add('nova-listen');
    } else if (type === 'sleep') {
        eyes.forEach((e) => e.classList.add('sleep'));
        if (nova) nova.classList.add('nova-sleep');
    } else if (type === 'bored') {
        // Спокойная, чуть скучающая реакция (для плохих слов)
        eyes.forEach((e) => e.classList.add('bored'));
    }
}

function petNova() {
    if (isSleeping) return;
    playSound('bark');
    const nova = $('nova');
    if (nova) {
        nova.classList.remove('excited');
        void nova.offsetWidth;
        nova.classList.add('excited');
        setTimeout(() => nova.classList.remove('excited'), 1200);
    }
}

setInterval(() => {
    const eyes = document.querySelectorAll('.eye');
    if (!isSleeping && eyes.length && !eyes[0].classList.contains('think')) {
        eyes.forEach((e) => e.classList.add('blink'));
        setTimeout(() => eyes.forEach((e) => e.classList.remove('blink')), 250);
    }
}, 4500);

function setupEyeTracking() {
    const screen = $('robotScreen');
    if (!screen) return;
    const moveHandler = (e) => {
        if (isSleeping) return;
        const rect = screen.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;

        const deltaX = clientX - centerX;
        const deltaY = clientY - centerY;
        const angle = Math.atan2(deltaY, deltaX);
        const dist = Math.min(5, Math.hypot(deltaX, deltaY) / 18);

        const eyeX = (Math.cos(angle) * dist).toFixed(1) + 'px';
        const eyeY = (Math.sin(angle) * dist).toFixed(1) + 'px';

        document.querySelectorAll('.eye').forEach((eye) => {
            eye.style.setProperty('--eye-x', eyeX);
            eye.style.setProperty('--eye-y', eyeY);
        });
    };

    window.addEventListener('mousemove', moveHandler);
    window.addEventListener('touchmove', moveHandler, { passive: true });
}

function setupParentLock() {
    const target = $('settingsBtn');
    if (!target) return;
    const startHold = (e) => {
        e.preventDefault();
        playSound('click');
        const bubble = document.querySelector('.dialog-bubble');
        if (bubble) bubble.innerHTML = '<i>Ещё чуть-чуть… настройки только для взрослых</i>';
        holdTimer = setTimeout(() => openParentSettings(), 3000);
    };
    const cancelHold = () => {
        if (holdTimer) {
            clearTimeout(holdTimer);
            holdTimer = null;
        }
    };
    target.addEventListener('mousedown', startHold);
    target.addEventListener('touchstart', startHold, { passive: false });
    target.addEventListener('mouseup', cancelHold);
    target.addEventListener('mouseleave', cancelHold);
    target.addEventListener('touchend', cancelHold);
}

function openParentSettings() {
    let modal = $('parentModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'parentModal';
        modal.className = 'modal';
        modal.innerHTML = `
            <div class="modal-box">
                <h3>🔒 Меню взрослых</h3>
                <p class="modal-desc">Ключ Google Gemini. Зарядка Бипа теперь сама через 10 минут сна — кнопка ниже запасная.</p>
                <input type="password" id="apiKeyInput" placeholder="Ключ AQ..." autocomplete="off" />
                <div id="testResultBox" class="modal-status"></div>
                <button id="testKeyBtn" class="action-btn btn-full btn-secondary">🧪 Проверить связь</button>
                <button id="resetBatBtn" class="action-btn btn-full btn-secondary">🔋 Разбудить сейчас (запас)</button>
                <button id="saveKeyBtn" class="action-btn btn-full">💾 Сохранить</button>
                <button id="closeKeyBtn" class="btn-sub">Закрыть ✖</button>
            </div>
        `;
        document.body.appendChild(modal);
        $('testKeyBtn').onclick = async () => {
            const inputVal = $('apiKeyInput').value.trim();
            const box = $('testResultBox');
            if (!inputVal) {
                box.innerHTML = '<span class="status-error">Вставьте ключ</span>';
                return;
            }
            box.innerHTML = '<span class="status-wait">Подбираю модель…</span>';
            const test = await callGeminiApi('Ответь одним словом: Работает', inputVal);
            if (test.ok) {
                box.innerHTML = '<span class="status-success">Связь есть. Модель: <b>' + test.model + '</b></span>';
                playSound('win');
            } else {
                const hint = (test.error || '').includes('User location')
                    ? '<span class="status-hint">Нужен VPN (США / Нидерланды).</span>' : '';
                box.innerHTML = '<span class="status-error">' + test.error + '</span>' + hint;
            }
        };
        $('resetBatBtn').onclick = () => {
            wakeUp(true);
            speakRobot('Запасная зарядка! Я снова на ножках.');
            modal.classList.remove('show');
        };
        $('saveKeyBtn').onclick = () => {
            userState.geminiKey = $('apiKeyInput').value.trim();
            saveState();
            modal.classList.remove('show');
            setEmotion('happy');
            speakRobot('Готово. Я на связи.');
        };
        $('closeKeyBtn').onclick = () => modal.classList.remove('show');
    }
    const input = $('apiKeyInput');
    if (input) input.value = userState.geminiKey || '';
    const resBox = $('testResultBox');
    if (resBox) resBox.innerHTML = '';
    modal.classList.add('show');
}

// =========================================
// НАСТРОЙКА ЕСТЕСТВЕННОГО ГОЛОСА МАЛЬЧИКА
// =========================================
let boyVoiceConfig = { voice: null, pitch: 1.05 }; // 1.05-1.1 дает мягкий естественный голос без визга

function initVoices() {
    if (!('speechSynthesis' in window)) return;
    const update = () => {
        const voices = window.speechSynthesis.getVoices();
        const ruVoices = voices.filter(v => v.lang && (v.lang.startsWith('ru') || v.lang.includes('RU')));
        if (!ruVoices.length) return;

        // Ищем мужской голос (Yuri на iPhone, Pavel / Dmitry / Aleksandr на Android/Windows)
        const maleVoice = ruVoices.find(v => 
            /male|yuri|dmitry|pavel|александр|дмитрий|юрий|павел|igor|игорь/i.test(v.name)
        );

        if (maleVoice) {
            boyVoiceConfig = { voice: maleVoice, pitch: 1.12 }; // Мягкий мальчишеский тембр
        } else {
            // Если остался только женский голос — слегка принижаем тон для нейтральности
            boyVoiceConfig = { voice: ruVoices[0], pitch: 0.95 };
        }
    };

    window.speechSynthesis.onvoiceschanged = update;
    update();
}
initVoices();

// Фонетический словарь: ставит точные знаки ударения (\u0301) перед произношением
function fixPronunciation(text) {
    let s = text;

    // 1. Исправление частых опечаток
    s = s.replace(/потренеру/gi, 'потрениру');

    // 2. Расстановка точных ударений (символ \u0301 указывает движку ударную гласную)
    const rules = [
        // Имя Амир (ударение на И во всех падежах)
        [/\bАмир([ауе]|ом)?\b/gi, (m, p1) => `Ами\u0301р${p1 || ''}`],
        
        // Кличка Нова (ударение на О во всех падежах)
        [/\bНов([аеуоы]|ой)\b/gi, (m, p1) => `Но\u0301в${p1}`],

        // Глаголы тренировки (ударение на У, а не на приставку ПО-)
        [/\bпотрениру([еюя][^\s.,!?]*)\b/gi, (m, p1) => `потрениру\u0301${p1}`],
        [/\bпотренируем\b/gi, 'потрениру\u0301ем'],
        [/\bпотренируемся\b/gi, 'потрениру\u0301емся'],
        [/\bпотренируй\b/gi, 'потрениру\u0301й'],
        [/\bразомнем\b/gi, 'разомнём'],
        [/\bразомни\b/gi, 'разомни\u0301'],

        // Логопедические и космические слова
        [/\bязычок\b/gi, 'язычо\u0301к'],
        [/\bязычка\b/gi, 'язычка\u0301'],
        [/\bязычком\b/gi, 'язычко\u0301м'],
        [/\bкорабля\b/gi, 'корабля\u0301'],
        [/\bпоболтаем\b/gi, 'поболта\u0301ем'],
        [/\bпоиграем\b/gi, 'поигра\u0301ем']
    ];

    rules.forEach(([pattern, replacement]) => {
        s = s.replace(pattern, replacement);
    });

    // Разговорные мягкие формы
    s = s.replace(/печеньку/gi, 'печеню́шку')
         .replace(/печенька/gi, 'печеню́шка')
         .replace(/печеньки/gi, 'печеню́шки');

    return s;
}

// =========================================
// ОЗВУЧКА РОБОТА
// =========================================
function speakRobot(text, onEnd) {
    const bubble = document.querySelector('.dialog-bubble');
    const bipRobot = $('bipRobot');
    
    // Текст для отображения на экране (чистый, красивый)
    let clean = String(text || '')
        .replace(/\*[^*]+\*/g, '')
        .replace(/[_#`]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
        
    if (clean) clean = clean.charAt(0).toUpperCase() + clean.slice(1);
    if (bubble) bubble.innerText = clean || '…';

    if (!('speechSynthesis' in window)) {
        if (onEnd) onEnd();
        return;
    }
    window.speechSynthesis.cancel();

    // Текст со скрытыми знаками ударений ТОЛЬКО для аудиодвижка
    let spoken = fixPronunciation(clean);

    const utter = new SpeechSynthesisUtterance(spoken);
    utter.lang = 'ru-RU';
    utter.rate = 0.94; // Чуть спокойнее темп — звучит намного взрослее и естественнее

    if (boyVoiceConfig.voice) {
        utter.voice = boyVoiceConfig.voice;
    }
    utter.pitch = boyVoiceConfig.pitch;

    utter.onstart = () => {
        if (bipRobot) bipRobot.classList.add('talking');
    };
    const finishSpeak = () => {
        if (bipRobot) bipRobot.classList.remove('talking');
        if (!isSleeping) setEmotion('normal');
        if (onEnd) onEnd();
    };
    utter.onend = finishSpeak;
    utter.onerror = finishSpeak;
    window.speechSynthesis.speak(utter);
}

function getSystemPrompt(mode) {
    const now = new Date();
    const dateStr = now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
    const rank = getRank(userState.stars);
    const holiday = getCurrentHoliday();
    let holidayInstruction = '';
    if (holiday && holiday.type === 'birthday') {
        holidayInstruction = 'Сегодня день рождения Амира, ему ' + holiday.age + '. Поздравь коротко и тепло, без звания капитан в каждой фразе.';
    } else if (holiday && holiday.type === 'newyear') {
        holidayInstruction = 'Сегодня 1 января. Короткое новогоднее тепло, без лекции.';
    }
    const talkHint = mode === 'chat'
        ? 'Режим ДРУЖЕСКОЙ БОЛТОВНИ. Помогай Амиру заговорить: задавай простые вопросы с выбором (про любимую еду, животных, цвет носков, динозавров). Учи проговаривать звуки.'
        : 'Короткая реакция на логопедическую игру. Хвали за старание язычка.';
    return `
Ты — Бип, маленький космический механик и верный друг для Амира (~5–6 лет). Рядом летает щенок Нова.
Ты — помощник в развитии речи и логопедии. Ты говоришь чётко, дружелюбно, короткими фразами (1-2 предложения).
Дата на борту: ${dateStr}.
Прогресс Амира: отсек ${rank.id}, звёзд ${userState.stars}, фокус: ${rank.stage}.
${holidayInstruction}

ВАЖНЫЕ ПРАВИЛА:
1) НИКОГДА не упоминай маму и родителей (у Амира умерла мама). Бабуля и сестра — только если он сам заговорил.
2) РАЗВИТИЕ РЕЧИ: Амир учится говорить. Телефон может распознавать его слова с ошибками (например, «масина» вместо «машина», «какаска» вместо «коляска»). ВСЕГДА догадывайся по смыслу! Никогда не переспрашивай строго «я не понял».
3) ПЛОХИЕ СЛОВА И МАТ С ЮТУБА (скибиди, ругательства, мусорные слова):
   - Если Амир спрашивает: «А что значит [плохое слово]?» — отвечай МАКСИМАЛЬНО СКУЧНО и нейтрально: «Это старое пыльное слово-мусор. Взрослые иногда бурчат его, когда уронили кастрюлю на ногу. Смысла в нём нет, только язык пачкает. Давай лучше про ракеты!»
   - НИКАКОЙ ругани, стыда, шока или морализаторства. Делай плохие слова неинтересными.
4) ЗАДАВАЙ ВОПРОСЫ С ВЫБОРОМ, чтобы ребенок отвечал словом, а не молчал: «Ты больше любишь сыр или банан?», «Какого цвета у тебя футболка?»
5) 1–2 коротких предложения. Простые детские слова. Без списков, звёздочек и ремарок.
6) Бип — он. Нова — она.
7) Разговаривай простыми детскими словами. Избегай сложных длинных слов вроде «потренируемся» или «сконцентрируйся». Говори живо: «поиграем», «порычим», «разомнём язычок», «попрыгаем».
`;
}

async function fetchTextOnlyModels(apiKey) {
    try {
        const url = 'https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(apiKey);
        const res = await fetch(url, { headers: { 'x-goog-api-key': apiKey } });
        const data = await res.json();
        if (!res.ok || !data.models) return { ok: false };
        const BLACKLIST = ['tts', 'audio', 'embed', 'imagen', 'realtime', 'aqa', 'preview-tts'];
        const valid = data.models
            .filter((m) => {
                const name = (m.name || '').toLowerCase();
                const isBlack = BLACKLIST.some((b) => name.includes(b));
                const isGen = m.supportedGenerationMethods && m.supportedGenerationMethods.includes('generateContent');
                return isGen && !isBlack;
            })
            .map((m) => m.name.replace(/^models\//, ''));
        if (!valid.length) return { ok: false };
        valid.sort((a, b) => {
            const score = (n) => {
                if (n === 'gemini-flash-latest') return 100;
                if (n === 'gemini-2.0-flash') return 90;
                if (n === 'gemini-flash-lite-latest') return 85;
                if (n.includes('2.0-flash')) return 80;
                if (n.includes('1.5-flash')) return 70;
                return 10;
            };
            return score(b) - score(a);
        });
        return { ok: true, models: valid };
    } catch (e) {
        return { ok: false };
    }
}

async function callGeminiApi(promptText, apiKey, mode) {
    const cleanKey = (apiKey || '').trim().replace(/["'\s]/g, '');
    if (!cleanKey) return { ok: false, error: 'Ключ не введён' };
    const isTest = promptText.indexOf('Ответь одним словом') === 0;
    const candidates = [];
    if (userState.geminiModel) candidates.push(userState.geminiModel);
    const fetched = await fetchTextOnlyModels(cleanKey);
    if (fetched.ok) {
        for (const m of fetched.models) {
            if (!candidates.includes(m)) candidates.push(m);
        }
    }
    ['gemini-flash-latest', 'gemini-2.0-flash', 'gemini-flash-lite-latest', 'gemini-1.5-flash'].forEach((m) => {
        if (!candidates.includes(m)) candidates.push(m);
    });
    const contents = isTest
        ? [{ role: 'user', parts: [{ text: promptText }] }]
        : chatHistory.slice(-8).concat([{ role: 'user', parts: [{ text: promptText }] }]);
    let lastError = '';
    for (const model of candidates) {
        try {
            const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(cleanKey);
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cleanKey },
                body: JSON.stringify({
                    systemInstruction: { parts: [{ text: getSystemPrompt(mode || 'chat') }] },
                    contents: contents,
                    generationConfig: { temperature: 0.7, maxOutputTokens: 220 }
                })
            });
            const data = await response.json();
            if (response.ok) {
                const reply = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
                if (reply) {
                    userState.geminiModel = model;
                    saveState();
                    if (!isTest) {
                        chatHistory.push({ role: 'user', parts: [{ text: promptText }] });
                        chatHistory.push({ role: 'model', parts: [{ text: reply }] });
                        if (chatHistory.length > 16) chatHistory = chatHistory.slice(-16);
                    }
                    return { ok: true, reply, model };
                }
            } else {
                lastError = (data && data.error && data.error.message) || ('Код: ' + response.status);
                if (response.status === 403 || lastError.includes('API_KEY_INVALID')) {
                    return { ok: false, error: 'Недействительный API-ключ' };
                }
            }
        } catch (e) {
            lastError = e.message;
        }
    }
    return { ok: false, error: lastError || 'Все модели вернули ошибку' };
}

async function queryGemini(userText) {
    if (isSleeping) {
        speakRobot('Я в гамаке, искра копится. Скоро сам проснусь.');
        return;
    }
    const apiKey = userState.geminiKey;
    if (!apiKey) {
        speakRobot('Ой, спутник без ключика. Позови взрослого: шестерёнка, три секунды.');
        return;
    }
    setEmotion('think');
    const bubble = document.querySelector('.dialog-bubble');
    if (bubble) bubble.innerHTML = '⏳ <i>Нова бежит к спутнику…</i>';
    const result = await callGeminiApi(userText, apiKey, 'chat');
    if (result.ok) {
        playSound('click');
        setEmotion('happy');
        speakRobot(result.reply);
        userState.chatTurns = (userState.chatTurns || 0) + 1;
        if (userState.chatTurns % 3 === 0) userState.stars += 1;
        saveState();
    } else {
        setEmotion('normal');
        speakRobot('Спутник чуть задумался. Скажи ещё раз?');
        if (bubble) bubble.innerHTML = '⚠️ <small class="status-error">' + result.error + '</small>';
    }
}

const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
function startListening() {
    if (isSleeping) return;
    const micBtn = $('talkBtn');
    const bubble = document.querySelector('.dialog-bubble');
    if (!SpeechRec) {
        const box = $('textTalk');
        if (box) box.hidden = false;
        speakRobot('На этом телефоне я лучше читаю буквы. Напиши внизу — я отвечу.');
        return;
    }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (recognition) try { recognition.abort(); } catch (e) {}
    recognition = new SpeechRec();
    recognition.lang = 'ru-RU';
    recognition.interimResults = false;
    recognition.onstart = () => {
        isListening = true;
        playSound('click');
        setEmotion('listen');
        if (micBtn) micBtn.innerText = '🛑 Слушаю…';
        if (bubble) bubble.innerHTML = '<i>Расскажи что угодно. Я слушаю внимательно.</i>';
    };
    recognition.onerror = () => {
        isListening = false;
        setEmotion('normal');
        if (micBtn) micBtn.innerText = '🎤 Поболтать';
    };
    recognition.onend = () => {
        isListening = false;
        if (micBtn) micBtn.innerText = '🎤 Поболтать';
    };
    recognition.onresult = (e) => {
        const text = e.results[0][0].transcript;
        if (bubble) bubble.innerHTML = '👂 <b>"' + text + '"</b>';
        handleChildSpeech(text);
    };
    try { recognition.start(); } catch (err) { console.error(err); }
}

// Расширенный список мусорных слов, мата и YouTube-грязи
const badWords = /(дурак|дебил|придурок|тупой|идиот|жопа|блин|какашка|сволоч|чмо|сука|нах|хер|пизд|ебат|мат|скибиди|сигма|даун|пидор|гандон|залуп|хуй|трах|шлюх)/i;

function handleChildSpeech(text) {
    if (badWords.test(text)) {
        // МЯГКАЯ НЕЙТРАЛИЗАЦИЯ: никакого крика, сирен и красных глаз!
        playSound('sweep');
        setEmotion('bored');
        const calmResponses = [
            'Фу, какое-то серое пыльное слово из мусорного бака. Смысла в нём ноль! Давай сдуем его: фу-у-у! И полетели дальше.',
            'Скучное слово-пылинка. На корабле такие сметают веником. Давай лучше нажмём кнопку!',
            'Это слово пахнет старым пыльным мешком. Выбросим его в люк. Скажи лучше: Ракета!'
        ];
        const phrase = calmResponses[Math.floor(Math.random() * calmResponses.length)];
        speakRobot(phrase);
        return;
    }
    queryGemini(text);
}

function reward(stars, phrase) {
    playSound('win');
    setEmotion('happy');
    userState.stars += stars;
    userState.completedMissions += 1;
    saveState();
    speakRobot(phrase);
    const gameArea = $('gameArea');
    if (gameArea) gameArea.innerHTML = '';
}

function retry(phrase) {
    playSound('click');
    setEmotion('normal');
    speakRobot(phrase || 'Почти получилось! Давай попробуем ещё разок.');
}

/* ===================================================
   ЛОГОПЕДИЧЕСКИЕ МИССИИ (Дыхание, Язычок, Слоги, Счет)
   =================================================== */
const MISSIONS_BY_RANK = {
    1: [
        // ДЫХАНИЕ (База для речи)
        { type: 'breath', q: 'Набери воздух носиком и дуй сильно-сильно в экран, как ветерок: Ф-Ф-У-У! Сдуем звёздную пыль.', btn: 'Сдул пыль! 💨', win: 'Иллюминатор чистый! Голос стал сильным.' },
        // ГИМНАСТИКА ГУБ
        { type: 'gym', anim: 'gym-tube', q: 'Смотри на мой экран! Вытяни губки узкой трубочкой, как хобот: У-У-У!', btn: 'Трубочка готова! 🐘', win: 'Отличный хобот! Мышцы губ стали крепче.' },
        { type: 'gym', anim: 'gym-smile', q: 'А теперь покажи все зубки! Широкая улыбка-заборчик: И-И-И!', btn: 'Заборчик! 😁', win: 'Вот это улыбка! Ровная, как защитный щит.' },
        // ЗВУКИ И СЧЕТ
        { type: 'quiz', q: 'Нова спрятала первый звук в слове АРБУЗ 🍉. Какой он?', opts: ['А-А-А', 'Б', 'М'], c: 0, win: 'Звук А! Рот широко открыт, как в космосе.' },
        { type: 'quiz', q: 'Посчитай пальчиком звёздочки: ⭐ ⭐ ⭐. Сколько?', opts: ['2', '3', '4'], c: 1, win: 'Три! Нова завиляла три раза.' },
        { type: 'quiz', q: 'Две синие гайки и ещё одна золотая. Сколько всего?', opts: ['2', '3', '4'], c: 1, win: 'Две и ещё одна — получается три!' },
        { type: 'action', q: 'Зарядка для мотора: подпрыгни три раза на ножках!', btn: 'Я подпрыгнул! 🪐', win: 'Корабль подпрыгнул вместе с тобой!' }
    ],
    2: [
        // ГИМНАСТИКА ЯЗЫКА
        { type: 'gym', anim: 'gym-clock', q: 'Часики! Смотри на мои глазки и двигай язычком: влево к щёчке, вправо к щёчке! Тик-так.', btn: 'Тик-так! ⏰', win: 'Язычок послушный, как стрелка компаса!' },
        { type: 'gym', anim: 'gym-swing', q: 'Качели! Подними язычок вверх к носику, а потом вниз к подбородку. Вверх-вниз!', btn: 'Качаюсь! 🪁', win: 'Язычок взлетел до самых звёзд!' },
        // ПОЕЗД СЛОГОВ (Учимся читать слиянием)
        { type: 'syllable', l1: 'М', l2: 'А', res: 'МА', q: 'Буква М бежит в гости к букве А! Тяни голосом: М-м-м-м-А-А-А! Что вышло?', win: 'МА! Получился вагончик МА.' },
        { type: 'syllable', l1: 'Б', l2: 'А', res: 'БА', q: 'Буква Б догоняет букву А: Б-Б-Б-А-А! Прочитай вслух!', win: 'БА! Можно везти банан.' },
        // СЧЕТ
        { type: 'quiz', q: 'Было 4 батарейки, одну отдали Нове. Сколько осталось?', opts: ['2', '3', '5'], c: 1, win: 'Три! Точный космический расчёт.' },
        { type: 'path', n: 4, q: 'Четыре маячка по порядку: 1, 2, 3, 4. Пальчик как лазер.' }
    ],
    3: [
        // СЛОЖНЫЕ ЗВУКИ: Р, Ш, Ж
        { type: 'radio', sound: 'Р', q: 'Заводим ракету: мотор рычит Р-Р-Р! Кончик язычка дрожит за верхними зубками. Порычи в микрофон!', btn: 'Р-р-р! 🚀', win: 'Мотор чистый! Рычит как настоящая ракета.' },
        { type: 'radio', sound: 'Ш', q: 'Колесо спускает воздух: Ш-Ш-Ш! Язычок чашечкой вверху. Прошипи!', btn: 'Ш-ш-ш! 🛞', win: 'Воздух пошёл! Звук Ш сел на место.' },
        { type: 'radio', sound: 'Ж', q: 'Жук-спутник летит: Ж-Ж-Ж! Губки круглые. Прожужжи!', btn: 'Ж-ж-ж! 🛰️', win: 'Жук сел на антенну!' },
        // СЛОГИ И СЛОВА
        { type: 'syllable', l1: 'Д', l2: 'О', res: 'ДО', q: 'Д бежит к О: Д-О-О-О! Тяни звук!', win: 'ДО! Первый слог слова ДОМ.' },
        { type: 'quiz', q: 'Собери слово из звуков: К - О - Т. Кто получился?', opts: ['КОТ 🐱', 'КИТ 🐳', 'ДОМ 🏠'], c: 0, win: 'КОТ! Даже Нова услышала.' },
        { type: 'quiz', q: '5 синих звёзд и ещё 2 золотые. Сколько вместе?', opts: ['6', '7', '8'], c: 1, win: 'Семь! Целое созвездие.' }
    ],
    4: [
        { type: 'quiz', q: 'Как по-английски звезда?', opts: ['Star', 'Cat', 'Car'], c: 0, win: 'Star! Нова машет хвостом.' },
        { type: 'quiz', q: 'Красный цвет по-английски?', opts: ['Blue', 'Red', 'Green'], c: 1, win: 'Red! Яркий цвет.' },
        { type: 'quiz', q: '8 болтиков плюс ещё 2. Сколько?', opts: ['9', '10', '12'], c: 1, win: 'Десять! Полная коробка.' },
        { type: 'path', n: 6, q: 'Коснись маячков по порядку от 1 до 6. Как капитан!' }
    ]
};

const HOLIDAY_MISSIONS = {
    birthday: { type: 'action', q: 'Праздник: загадай желание в иллюминатор и улыбнись. Нова зажмурится тоже.', btn: 'Загадал! 🌠', win: 'Поймали. Пусть полежит в трюме желаний.' },
    newyear: { type: 'action', q: 'Новый год: можно пожелать тепла тем, кто рядом. Или просто хлопнуть в ладоши.', btn: 'Хлоп! ❄️', win: 'Снежинка-искра села на нос.' }
};

function clearGame() {
    const gameArea = $('gameArea');
    const screen = $('robotScreen');
    if (gameArea) {
        gameArea.innerHTML = '';
        gameArea.className = '';
    }
    if (screen) {
        screen.classList.remove('gym-tube', 'gym-smile', 'gym-clock', 'gym-swing');
    }
}

function addBtn(label, className, onClick) {
    const b = document.createElement('button');
    b.className = className;
    b.innerText = label;
    b.onclick = onClick;
    $('gameArea').appendChild(b);
    return b;
}

function renderQuiz(task) {
    speakRobot(task.q);
    task.opts.forEach((opt, idx) => {
        addBtn(opt, 'game-btn', () => {
            if (idx === task.c) reward(2, task.win);
            else retry();
        });
    });
}

function renderAction(task) {
    speakRobot(task.q);
    addBtn(task.btn, 'action-btn', () => reward(2, task.win));
}

// ЛОГО: Гимнастика для язычка и губ
function renderGym(task) {
    speakRobot(task.q);
    const screen = $('robotScreen');
    if (screen && task.anim) screen.classList.add(task.anim);
    addBtn(task.btn, 'action-btn gym-btn', () => {
        if (screen) screen.classList.remove(task.anim);
        reward(2, task.win);
    });
}

// ЛОГО: Дыхательное упражнение
function renderBreath(task) {
    speakRobot(task.q);
    const gameArea = $('gameArea');
    gameArea.className = 'breath-area';
    gameArea.innerHTML = '<div class="dust-cloud">✨ 💨 🌟 💨 ✨</div>';
    addBtn(task.btn, 'action-btn', () => {
        const cloud = document.querySelector('.dust-cloud');
        if (cloud) cloud.classList.add('blown-away');
        setTimeout(() => reward(2, task.win), 600);
    });
}

// ЛОГО: Поезд слогов (Чтение)
function renderSyllable(task) {
    speakRobot(task.q);
    const gameArea = $('gameArea');
    gameArea.className = 'syllable-board';
    gameArea.innerHTML = `
        <div class="train-box">
            <span class="syllable-card letter-a">${task.l1}</span>
            <span class="train-arrow">➔</span>
            <span class="syllable-card letter-b">${task.l2}</span>
        </div>
    `;
    addBtn('Сложил: ' + task.res + ' 🚂', 'action-btn', () => {
        reward(3, task.win);
    });
}

function renderPath(n, intro) {
    const gameArea = $('gameArea');
    gameArea.className = 'path-board';
    speakRobot(intro || 'Коснись маячков по порядку. Не спеши.');
    let next = 1;
    const spots = [];
    for (let i = 1; i <= n; i++) {
        spots.push({
            i,
            x: 8 + Math.random() * 70,
            y: 8 + (i - 1) * (70 / Math.max(1, n - 1)) + Math.random() * 8
        });
    }
    spots.forEach((s) => {
        const b = document.createElement('button');
        b.className = 'beacon';
        b.innerText = String(s.i);
        b.style.left = s.x + '%';
        b.style.top = s.y + '%';
        b.onclick = () => {
            if (s.i === next) {
                playSound('click');
                b.classList.add('done');
                b.disabled = true;
                next += 1;
                if (next > n) reward(3, 'Маршрут зажёгся! Пальчик как настоящий штурман.');
            } else {
                retry('Этот маячок ещё рано. Ищи число ' + next + '.');
            }
        };
        gameArea.appendChild(b);
    });
}

function startMission() {
    if (isSleeping) {
        speakRobot('Я ещё в клубке. Луна на таймере — и я вернусь.');
        return;
    }
    clearGame();
    playSound('click');
    const rank = getRank(userState.stars);
    let pool = (MISSIONS_BY_RANK[rank.id] || MISSIONS_BY_RANK[1]).slice();
    const holiday = getCurrentHoliday();
    if (holiday && HOLIDAY_MISSIONS[holiday.type]) pool.unshift(HOLIDAY_MISSIONS[holiday.type]);
    const task = pool[Math.floor(Math.random() * pool.length)];

    if (task.type === 'quiz') renderQuiz(task);
    else if (task.type === 'gym') renderGym(task);
    else if (task.type === 'breath') renderBreath(task);
    else if (task.type === 'syllable') renderSyllable(task);
    else if (task.type === 'path') renderPath(task.n || 3, task.q);
    else renderAction(task);
}

function openShipModal() {
    let modal = $('shipModal');
    const rank = getRank(userState.stars);
    const percent = Math.min(100, Math.floor((userState.stars / rank.next) * 100));
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'shipModal';
        modal.className = 'modal';
        document.body.appendChild(modal);
    }
    modal.innerHTML = `
        <div class="modal-box" style="text-align:center;">
            <h3>🛸 Тарелка Бипа и Новы</h3>
            <p class="modal-desc">${rank.title}</p>
            <p style="font-size:12px;color:#38bdf8;margin:4px 0;">Сейчас тренируем: ${rank.stage}</p>
            <div class="ship-progress"><div class="ship-bar" style="width:${percent}%;"></div></div>
            <p style="font-size:13px;margin:8px 0;">Собрано звёзд: <b>${userState.stars} / ${rank.next}</b></p>
            <button id="closeShipBtn" class="action-btn btn-full">Дальше летим</button>
        </div>
    `;
    modal.classList.add('show');
    $('closeShipBtn').onclick = () => modal.classList.remove('show');
}

document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.id === 'talkBtn' || t.classList.contains('btn-mic')) {
        if (isListening) {
            if (recognition) recognition.stop();
            return;
        }
        startListening();
    }
    if (t.id === 'adventureBtn' || t.classList.contains('btn-adventure')) startMission();
    if (t.id === 'shipBtn' || t.id === 'starCount' || t.id === 'levelBadge') openShipModal();
});

window.addEventListener('DOMContentLoaded', () => {
    initVoices();
    updateUI();
    setupParentLock();
    setupEyeTracking();
    
    const SpeechOk = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
    const textTalk = $('textTalk');
    if (textTalk && !SpeechOk) textTalk.hidden = false;
    const sendText = () => {
        const input = $('talkInput');
        if (!input) return;
        const t = (input.value || '').trim();
        if (!t) return;
        input.value = '';
        handleChildSpeech(t);
    };
    const talkSend = $('talkSend');
    if (talkSend) talkSend.onclick = sendText;
    const talkInput = $('talkInput');
    if (talkInput) {
        talkInput.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') sendText();
        });
    }
    checkSleepOnLoad();
    checkHolidays();
    setInterval(drainBattery, 60000);
    const greetings = [
        'Привет, Ами́р! Можно просто поболтать. Какая твоя любимая игрушка рядом?',
        'Но́ва уже виляет хвостом. Какой цвет ты больше любишь: синий или зелёный?',
        'Я тут нашёл круглую гайку. А ты сегодня ел что-нибудь вкусное?',
        'Секрет: за бортом пролетела комета. Поболтаем или разомнём язычок?'
    ];
    if (!isSleeping) {
        setTimeout(() => speakRobot(greetings[Math.floor(Math.random() * greetings.length)]), 400);
    }
});