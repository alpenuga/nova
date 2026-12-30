/**
 * БИП + НОВА — живой напарник для Амира (подготовка к школе, ~5–6 лет)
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
    if (stars < 15) return { id: 1, title: 'Искра ✨', next: 15, stage: 'звуки, счёт 1–5, пальчики' };
    if (stars < 40) return { id: 2, title: 'Комета 🌠', next: 40, stage: 'слоги, счёт до 10, логика' };
    if (stars < 80) return { id: 3, title: 'Мотор 🛠️', next: 80, stage: 'слова, +/− до 10, речь' };
    return { id: 4, title: 'Орбита 🌌', next: 150, stage: 'счёт до 20, имя, английские позывные' };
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
        } else if (type === 'virus') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(220, now);
            osc.frequency.linearRampToValueAtTime(110, now + 0.3);
            gain.gain.setValueAtTime(0.2, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.3);
            osc.start(now);
            osc.stop(now + 0.3);
        } else if (type === 'bark') {
            // Радостный короткий звук Новы
            osc.type = 'sine';
            osc.frequency.setValueAtTime(700, now);
            osc.frequency.exponentialRampToValueAtTime(1100, now + 0.1);
            gain.gain.setValueAtTime(0.12, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.1);
            osc.start(now);
            osc.stop(now + 0.1);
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
    const robotScreen = document.querySelector('.robot-screen');
    const eyes = document.querySelectorAll('.eye');
    const cheeks = document.querySelectorAll('.cheek');
    const nova = $('nova');
    eyes.forEach((e) => { e.className = 'eye'; });
    cheeks.forEach((c) => c.classList.remove('show'));
    if (robotScreen) robotScreen.classList.remove('listen', 'shake', 'jump');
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
    } else if (type === 'virus') {
        eyes.forEach((e) => e.classList.add('virus'));
        if (robotScreen) robotScreen.classList.add('shake');
    } else if (type === 'sleep') {
        eyes.forEach((e) => e.classList.add('sleep'));
        if (nova) nova.classList.add('nova-sleep');
    }
}

// Погладить Нову (реакция)
function petNova() {
    if (isSleeping) return;
    playSound('bark');
    const nova = $('nova');
    if (nova) {
        nova.classList.remove('excited');
        void nova.offsetWidth; // сброс для повторного вызова анимации
        nova.classList.add('excited');
        setTimeout(() => nova.classList.remove('excited'), 1200);
    }
}

// Моргание глаз
setInterval(() => {
    const eyes = document.querySelectorAll('.eye');
    if (!isSleeping && eyes.length && !eyes[0].classList.contains('think') && !eyes[0].classList.contains('virus')) {
        eyes.forEach((e) => e.classList.add('blink'));
        setTimeout(() => eyes.forEach((e) => e.classList.remove('blink')), 250);
    }
}, 4500);

// Слежение глаз Бипа за пальцем или мышкой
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
                playSound('virus');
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

function speakRobot(text, onEnd) {
    const bubble = document.querySelector('.dialog-bubble');
    const bipRobot = $('bipRobot');
    let clean = String(text || '')
        .replace(/\*[^*]+\*/g, '')
        .replace(/[_#`]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    clean = clean.replace(/Но́ва/g, 'Нова');
    if (clean) clean = clean.charAt(0).toUpperCase() + clean.slice(1);
    let spoken = clean.replace(/Нова/gi, 'Но́ва');
    spoken = spoken
        .replace(/печеньку/gi, 'печенюшку')
        .replace(/печенька/gi, 'печенюшка')
        .replace(/печеньки/gi, 'печенюшки');
    if (bubble) bubble.innerText = clean || '…';
    if (!('speechSynthesis' in window)) {
        if (onEnd) onEnd();
        return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(spoken);
    utter.lang = 'ru-RU';
    utter.rate = 0.98;
    utter.pitch = 1.28;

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
        ? 'Сейчас режим БОЛТОВНИ. Иди за темой ребёнка. Не возвращай на уроки, пока сам не захочет. Можно 1 секрет корабля или 1 шутка.'
        : 'Сейчас короткая реакция на игру. Не читай нотацию.';
    return `
Ты — Бип, маленький космический механик (похоже на ёжика с искрой). Рядом летает комета-щенок Нова: она виляет хвостом, чихает искрами, иногда путает болт с печенькой.
Ты НЕ строгий учитель и НЕ воспитатель на линейке. Ты напарник-неумеха: сам учишься, ошибаешься, смеёшься, просишь помочь.
Друга зовут Амир, ему около 6 лет (родился 30 ноября 2020). Дата на борту: ${dateStr}.
Скрытый прогресс (ребёнку не объявляй цифрами): отсек ${rank.id}, звёзд ${userState.stars}, сейчас учим: ${rank.stage}.
${holidayInstruction}
ЖЕЛЕЗНЫЕ ПРАВИЛА:
1) НИКОГДА не говори слово «мама» и не говори о родителях. У Амира умерла мама.
2) Бабуля и старшая сестра — редко. Только если ребёнок сам заговорил ИЛИ один тёплый намёк раз в долгий разговор. Запрещено: «ты защитник бабули», «главный помощник семьи», «иди помоги бабуле» в каждом ответе.
3) Имя «Амир» — не чаще чем каждое 4-е сообщение. Не начинай ответ с имени. «Капитан» — редкая награда, не привычка.
4) 1–3 коротких предложения. Максимум один вопрос. Простой язык.
5) ${talkHint}
6) Если спрашивает «почему?» — коротко и интересно про мир, космос, животных, еду. Это важнее букв.
7) Учёбу маскируй игрой: звук — запчасть, слог — вагончик, ошибка — «почти, полетели гайки». Никогда не говори «неправильно».
8) Плохие слова = ржавый вирус: комедия, чихание Новы, не стыд и не мораль.
9) Не обещай то, чего нет в игре. Не проси взрослых. Не читай списки правил.
10) Иногда Бип чего-то не знает и просит научить — это хорошо.
11) Никаких звёздочек, markdown и сценических ремарок. Не пиши *виляет хвостом*, **жирный**, списки. Только обычные короткие предложения, как вслух ребёнку.
12) Не повторяй шутку про печеньку/гайку, если только что её говорил.
13) Ответ всегда с заглавной буквы, законченная мысль, не обрывок.
14) Бип — он. О себе: я забыл, я путаю, я нашёл. Никогда: я забыла, я путаешь, я сама.
15) Нова — она. Про неё: залезла, забыла, виляет.
16) Пиши грамотно: «я путаю», «ты путаешь». Запрещено «я путаешь».
17) В ответе пиши имя Нова БЕЗ знака ударения. Не пиши Но́ва.
18) Не выдумывай прошлое («вчера», «под кроватью»), если ребёнок сам это не сказал сейчас.
19) Запрещены повторы: гайка, печенька, коврик, люк, кровать, пончик, колесо — если это уже было в недавнем разговоре.
20) Ровно 1–2 коротких предложения. Один простой вопрос ИЛИ без вопроса. Запрещено: «чем наполнены дни», «какие штуки интересные делаешь», длинные истории про ремонт.
21) Вопросы как другу 6 лет: ел ли что-то вкусное, какая игрушка рядом, кого видел, прыгал ли, какой цвет любишь.
22) Сначала про ребёнка или новый маленький секрет корабля. Не начинай каждый раз с Новы.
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
        playSound('virus');
        setEmotion('virus');
        speakRobot('Спутник чихнул. Попробуем ещё раз чуть позже.');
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
        if (bubble) bubble.innerHTML = '<i>Расскажи что угодно. Хоть про динозавров.</i>';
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

const badWords = /(дурак|дебил|придурок|тупой|идиот|жопа|блин|какашка|сволоч|чмо|сука|нах|хер|пизд|ебат|мат)/i;
function handleChildSpeech(text) {
    if (badWords.test(text)) {
        playSound('virus');
        setEmotion('virus');
        speakRobot('Пчхи! Ржавый вирус. Нова чихнула искрами. Скажи антивирус: «Тысяча комет!»');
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
    playSound('virus');
    setEmotion('virus');
    speakRobot(phrase || 'Почти! У нас полетели гайки. Давай ещё разок вместе.');
}

const MISSIONS_BY_RANK = {
    1: [
        { type: 'quiz', q: 'Нова спрятала первый звук в слове АРБУЗ 🍉. Какой он?', opts: ['А', 'Б', 'М'], c: 0, win: 'Люк открылся! Звук А — как удивлённый рот.' },
        { type: 'quiz', q: 'Пушистый КОТ 🐱 запрыгнул на панель. С какого звука он начинается?', opts: ['О', 'К', 'Т'], c: 1, win: 'К! Кот сел ровно на кнопку.' },
        { type: 'quiz', q: 'Какая буква круглая, как иллюминатор?', opts: ['О', 'Т', 'К'], c: 0, win: 'Буква О. Можно смотреть на звёзды.' },
        { type: 'quiz', q: 'Посчитай пальчиком: ⭐ ⭐ ⭐. Сколько?', opts: ['2', '3', '4'], c: 1, win: 'Три! Нова виляет три раза.' },
        { type: 'quiz', q: 'Две синие гайки и ещё одна золотая. Сколько всего?', opts: ['2', '3', '4'], c: 1, win: '2 и ещё 1 — это 3. Я бы сам запутался.' },
        { type: 'quiz', q: 'Кто летит быстрее всех к луне из сыра?', opts: ['Улитка', 'Ракета 🚀', 'Самокат'], c: 1, win: 'Ракета. Улитку мы возьмём в отпуск.' },
        { type: 'path', n: 3, q: 'Пальцем по маячкам по порядку: 1, потом 2, потом 3. Как следы на пыли.' },
        { type: 'emotion', q: 'У Бипа искры злые — тучка гнева. Какое у тебя сейчас чувство?' },
        { type: 'action', q: 'Космическая зарядка: подпрыгни три раза, как Нова за хвост.', btn: 'Я прыгнул! 🪐', win: 'Корабль подпрыгнул вместе с тобой!' }
    ],
    2: [
        { type: 'quiz', q: 'Вагончики: Б и А едут вместе. Как звучит состав?', opts: ['БА', 'БО', 'БУ'], c: 0, win: 'БА! Можно везти банан.' },
        { type: 'quiz', q: 'Собери слово: Д-О-М. Что получилось?', opts: ['ДОМ', 'ДЫМ', 'КОТ'], c: 0, win: 'ДОМ. Даже Нова прочитала носом.' },
        { type: 'quiz', q: 'Что здесь лишнее в отсеке «еда»?', opts: ['Яблоко 🍏', 'Банан 🍌', 'Ракета 🚀'], c: 2, win: 'Ракета сырая, её не едят. В космос её.' },
        { type: 'quiz', q: '4 батарейки, одну потратили на прыжок. Сколько осталось?', opts: ['2', '3', '5'], c: 1, win: 'Три. Я тоже так посчитал, честно.' },
        { type: 'quiz', q: 'На какой свет можно катить тележку по космодрому?', opts: ['Красный 🔴', 'Жёлтый', 'Зелёный 🟢'], c: 2, win: 'Зелёный — путь свободен. Красный — тормоз Новы.' },
        { type: 'radio', sound: 'Ш', q: 'Рация: прошипи Ш-Ш-Ш, как спускающийся воздух из шины.', btn: 'Ш-ш-ш! 📻', win: 'Шина накачана. Звук Ш сел в мотор.' },
        { type: 'path', n: 4, q: 'Четыре маячка по порядку. Не торопись — пальчик как кисточка.' },
        { type: 'family', q: 'Если захочешь — покажи бабуле свою звезду или просто улыбнись ей. Можно потом.', btn: 'Сделаю / уже сделал 💛', win: 'Тепло. Можно и просто потом.' }
    ],
    3: [
        { type: 'radio', sound: 'Р', q: 'Рация: мотор Р-Р-Р, как маленькая ракета заводится.', btn: 'Р-р-р! 🚀', win: 'Мотор чистый. Даже я не запутал язык.' },
        { type: 'radio', sound: 'Ж', q: 'Прожужжи Ж-Ж-Ж, как жук-спутник.', btn: 'Ж-ж-ж! 🛰️', win: 'Жук сел на антенну. Связь есть.' },
        { type: 'radio', sound: 'Л', q: 'Самолёт Л-Л-Л: язычок как мягкое крыло.', btn: 'Л-л-л! ✈️', win: 'Крыло ровное. Летим.' },
        { type: 'quiz', q: 'Подними ПРАВУЮ руку — правый штурвал. Какая это сторона для тебя?', opts: ['Вот она, правая ✋', 'Левая', 'Обе сразу'], c: 0, win: 'Правый борт в порядке.' },
        { type: 'quiz', q: '5 синих и ещё 2 золотые. Сколько звёзд в куче?', opts: ['6', '7', '8'], c: 1, win: 'Семь. Куча не упала за борт.' },
        { type: 'quiz', q: 'Где куча больше: ⭐⭐⭐ или ⭐⭐?', opts: ['Три больше', 'Две больше', 'Одинаково'], c: 0, win: 'Три тяжелее. Корабль чуть накренился туда.' },
        { type: 'quiz', q: 'Прочитай груз: К-О-Т. Что везём?', opts: ['КОТ', 'КИТ', 'СОК'], c: 0, win: 'Кот. Пусть спит в трюме, только без клубков в проводах.' },
        { type: 'path', n: 5, q: 'Пять маячков: линия, как палочка буквы. 1→2→3→4→5.' },
        { type: 'family', q: 'Можно рассмешить сестрёнку или обнять, если она рядом. Не обязан прямо сейчас.', btn: 'Ок! 🤗', win: 'Доброе слово — тоже запчасть.' }
    ],
    4: [
        { type: 'quiz', q: 'Позывной: как по-английски звезда?', opts: ['Star', 'Cat', 'Car'], c: 0, win: 'Star! Нова лает: стар-стар.' },
        { type: 'quiz', q: 'Красный люк. Как цвет по-английски?', opts: ['Blue', 'Red', 'Green'], c: 1, win: 'Red. Красный как нос от мороза.' },
        { type: 'quiz', q: 'Rocket — это что?', opts: ['Ракета', 'Ложка', 'Диван'], c: 0, win: 'Ракета. Ложку оставим для супа.' },
        { type: 'quiz', q: 'Скажи инопланетянину привет. Как?', opts: ['Hello', 'Bye', 'Stop'], c: 0, win: 'Hello! Он помахал тремя руками.' },
        { type: 'quiz', q: '8 болтов плюс 2. Сколько?', opts: ['9', '10', '12'], c: 1, win: 'Десять. Целая коробка.' },
        { type: 'quiz', q: 'На какой планете наш дом?', opts: ['Марс', 'Земля', 'Юпитер'], c: 1, win: 'Земля. Голубая, как иллюминатор.' },
        { type: 'path', n: 6, q: 'Напыли имя-силу: коснись маячков по порядку — как буквы А М И Р, только точками.' },
        { type: 'quiz', q: 'Что лишнее среди животных?', opts: ['Кот 🐱', 'Пёс 🐶', 'Автобус 🚌'], c: 2, win: 'Автобус не гавкает. Хотя Нова пробовала.' }
    ]
};

const HOLIDAY_MISSIONS = {
    birthday: { type: 'action', q: 'Праздник: загадай желание в иллюминатор и улыбнись. Нова зажмурится тоже.', btn: 'Загадал! 🌠', win: 'Поймали. Пусть полежит в трюме желаний.' },
    newyear: { type: 'action', q: 'Новый год: можно пожелать тепла тем, кто рядом. Или просто хлопнуть в ладоши.', btn: 'Хлоп! ❄️', win: 'Снежинка-искра села на нос.' }
};

function clearGame() {
    const gameArea = $('gameArea');
    if (gameArea) {
        gameArea.innerHTML = '';
        gameArea.className = '';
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
    addBtn(task.btn, 'action-btn', () => reward(task.type === 'family' ? 2 : 3, task.win));
}

function renderEmotion() {
    speakRobot('Сначала помоги мне. Нажми, какое чувство похоже на твоё — или на моё.');
    const row = [
        { t: 'Злюсь 😠', talk: 'Тучка гнева. Давай вместе: нос как трубочка, сдуй тучку три раза. Я тоже дую.' },
        { t: 'Грустно 😢', talk: 'Тогда сядем рядышком. Нова положит хвост-комету на плечо. Можно просто подышать.' },
        { t: 'Радость 😊', talk: 'Ура! Щёчки розовые. Давай подпрыгнем внутри, даже сидя.' }
    ];
    row.forEach((item) => {
        addBtn(item.t, 'game-btn', () => {
            if (item.t.indexOf('Злюсь') === 0) {
                speakRobot(item.talk);
                $('gameArea').innerHTML = '';
                addBtn('Сдул тучку 💨', 'action-btn', () => reward(2, 'Тучка улетела. Искры снова добрые.'));
            } else {
                reward(2, item.talk);
            }
        });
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
    pool = pool.filter((m) => m.type !== 'family' || Math.random() < 0.12);
    const holiday = getCurrentHoliday();
    if (holiday && HOLIDAY_MISSIONS[holiday.type]) pool.unshift(HOLIDAY_MISSIONS[holiday.type]);
    const roll = Math.random();
    let task;
    if (roll < 0.18) {
        const paths = pool.filter((m) => m.type === 'path');
        task = paths[0] || pool[0];
    } else {
        task = pool[Math.floor(Math.random() * pool.length)];
    }
    if (task.type === 'quiz') renderQuiz(task);
    else if (task.type === 'emotion') renderEmotion();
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
            <p style="font-size:12px;color:#38bdf8;margin:4px 0;">Сейчас открыт отсек: ${rank.stage}</p>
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
    updateUI();
    setupParentLock();
    setupEyeTracking(); // Включаем интерактивный взгляд Бипа
    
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
        'Привет. Можно просто поболтать — хоть про суп, хоть про динозавров.',
        'Нова уже виляет. Полетели чинить тарелку или сначала секрет?',
        'Я тут чуть кнопку не проглотил. Ты как, на связи?',
        'Слышишь, за бортом что-то звякнуло. Как думаешь, звезда или ложка?',
        'У меня нос зачесался от звёздной пыли. Ты сегодня уже прыгал?',
        'Секрет: в трюме спрятался синий болтик. У тебя любимый цвет какой?',
        'Можно никуда не лететь. Просто скажи, что ты ел.',
        'Нова хочет узнать: ты больше любишь котов или ракеты?'
    ];
    if (!isSleeping) {
        setTimeout(() => speakRobot(greetings[Math.floor(Math.random() * greetings.length)]), 400);
    }
});