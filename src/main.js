import './style.css';
import { cycles } from './cycles.js';

// Firefox 检测：为 html 添加标识类，供 CSS 针对性处理原生控件差异
if (typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent)) {
    document.documentElement.classList.add('is-firefox');
}

const API_URL = 'https://open.er-api.com/v6/latest/CNY';
// 汇率本地缓存时长（小时）。免费 API 一般每天更新一次，12h 足够。
const RATE_CACHE_HOURS = 12;
// 用户手动刷新汇率次数上限（每 RATE_CACHE_HOURS 内）。防止误触刷爆免费 API 配额。
const MANUAL_REFRESH_LIMIT = 2;
const SHARE_IMAGE_MIME_TYPE = 'image/webp';
const SHARE_IMAGE_QUALITY = 0.98;
const currencySymbols = {
    'USD': '$', 'EUR': '\u20AC', 'GBP': '\u00A3', 'JPY': '\u00A5',
    'CNY': '\u00A5', 'HKD': 'HK$', 'AUD': 'A$', 'SGD': 'S$',
    'KRW': '\u20A9', 'TWD': 'NT$', 'CAD': 'C$'
};

const els = {
    price: document.getElementById('price'),
    currency: document.getElementById('currency'),
    cycles: document.getElementsByName('cycle'),
    dueDate: document.getElementById('dueDate'),
    tradeDate: document.getElementById('tradeDate'),
    customRate: document.getElementById('customRate'),
    apiRateDisplay: document.getElementById('apiRateDisplay'),
    refreshBtn: document.getElementById('refreshRateBtn'),
    refreshIcon: document.getElementById('refreshIcon'),
    symbolDisplay: document.querySelector('.symbol-display'),
    finalValue: document.getElementById('finalValue'),
    originalCurrencyValue: document.getElementById('originalCurrencyValue'),
    amountCopyTip: document.getElementById('amountCopyTip'),
    premiumInput: document.getElementById('premiumInput'),
    salePriceInput: document.getElementById('salePriceInput'),
    daysRemaining: document.getElementById('daysRemaining'),
    progressBar: document.getElementById('progressBar'),
    progressText: document.getElementById('progressText'),
    priceCNYPreview: document.getElementById('priceCNYPreview'),
    toast: document.getElementById('toast'),
    rateLimitTip: document.getElementById('rateLimitTip'),
    themeToggle: document.getElementById('themeToggle'),
    themeToggleKnob: document.getElementById('themeToggleKnob')
};

let rateLimitTimer = null;
let rateVersion = 0;
let remainingValueCNY = 0;
let quoteLastEdited = 'premium';

window.addEventListener('DOMContentLoaded', () => {
    initTheme();
    loadInputsFromCookie();
    initQuoteFields();
    initDates();
    syncDateDisplay(els.dueDate);
    syncDateDisplay(els.tradeDate);
    initRates();
    setupEventListeners();
    calculate();
    document.getElementById('captureRoot').removeAttribute('inert');
    document.getElementById('appLoader').remove();
});

function setupEventListeners() {
    const debouncedSave = debounce(saveInputsToCookie, 500);

    document.getElementById('resetInputs').addEventListener('click', () => {
        debouncedSave.cancel();
        resetInputs();
    });

    [els.price, els.dueDate, els.tradeDate, els.customRate].forEach(el => el.addEventListener('input', () => {
        if (el.type === 'date') syncDateDisplay(el);
        calculate();
        debouncedSave();
    }));

    [els.dueDate, els.tradeDate].forEach(el => el.addEventListener('change', () => {
        syncDateDisplay(el);
        calculate();
        saveInputsToCookie();
    }));
    
    els.cycles.forEach(radio => {
        const { light, dark } = cycles[radio.value];
        radio.nextElementSibling.style.setProperty('--cycle-light', light);
        radio.nextElementSibling.style.setProperty('--cycle-dark', dark);
        radio.addEventListener('change', () => {
            calculate();
            saveInputsToCookie();
        });
    });

    els.currency.addEventListener('change', () => {
        updateCurrencySymbol();
        initRates(); 
        calculate();
        saveInputsToCookie();
    });

    els.refreshBtn.addEventListener('click', manualRefreshRate); 
    els.themeToggle.addEventListener('click', toggleTheme);
    els.finalValue.addEventListener('click', copyFinalValueAmount);
    els.finalValue.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        copyFinalValueAmount();
    });

    [els.premiumInput, els.salePriceInput].forEach(el => {
        el.addEventListener('input', () => {
            quoteLastEdited = el === els.salePriceInput ? 'sale' : 'premium';
            syncQuoteFields();
            debouncedSave();
        });

        el.addEventListener('blur', () => {
            syncQuoteFields({ formatActive: true });
            saveInputsToCookie();
        });
    });

    // Firefox：date input 改为 visibility:hidden，不接收点击 → 在 wrapper 上绑定点击来触发 showPicker()
    // 非 Firefox：原生透明日历指示器在 webkit 上会自己响应点击，同时下面的 icon handler 作为后备
    if (document.documentElement.classList.contains('is-firefox')) {
        document.querySelectorAll('.date-input-wrapper').forEach((wrapper) => {
            wrapper.addEventListener('click', () => {
                const input = wrapper.querySelector('input[type="date"]');
                if (!input) return;
                try {
                    if (typeof input.showPicker === 'function') {
                        input.showPicker();
                    } else {
                        input.focus();
                    }
                } catch (err) {
                    // ignore
                }
            });
        });
    } else {
        // 非 Firefox：点击右侧自定义日历图标触发 picker
        document.querySelectorAll('.date-input-wrapper .date-input-icon').forEach((icon) => {
            icon.addEventListener('click', (e) => {
                const input = icon.parentElement && icon.parentElement.querySelector('input[type="date"]');
                if (!input) return;
                e.preventDefault();
                try {
                    if (typeof input.showPicker === 'function') {
                        input.showPicker();
                    } else {
                        input.focus();
                    }
                } catch (err) {
                    input.focus();
                }
            });
        });
    }

    // 价格 / 汇率 输入校验：负数或非法时高亮红边
    [els.price, els.customRate].forEach(el => {
        el.addEventListener('input', () => validateNumberInput(el));
        validateNumberInput(el);
    });

    els.salePriceInput.addEventListener('input', () => validateNumberInput(els.salePriceInput));
    validateNumberInput(els.salePriceInput);

    // ESC 关闭模态 / 限流提示
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (!modal.el.classList.contains('hidden')) closeImageModal();
        if (els.rateLimitTip.classList.contains('show')) hideRateLimitTip();
    });
}

function validateNumberInput(el) {
    const raw = el.value.trim();
    if (raw === '') {
        el.classList.remove('input-invalid');
        return true;
    }
    const v = parseFloat(raw);
    const ok = Number.isFinite(v) && v >= 0;
    el.classList.toggle('input-invalid', !ok);
    return ok;
}

function initQuoteFields() {
    updateQuotePlaceholders();
    syncQuoteFields();
}

function parseQuoteValue(value) {
    if (typeof value !== 'string' || value.trim() === '') return NaN;
    return parseFloat(value);
}

function formatMoney(value) {
    return Number.isFinite(value) ? value.toFixed(2) : '';
}

function updatePremiumTone(value) {
    els.premiumInput.classList.remove('premium-positive', 'premium-negative', 'premium-neutral');

    if (!Number.isFinite(value) || value === 0) {
        els.premiumInput.classList.add('premium-neutral');
    } else if (value > 0) {
        els.premiumInput.classList.add('premium-positive');
    } else {
        els.premiumInput.classList.add('premium-negative');
    }
}

function updateSaleTone(isNeutral) {
    els.salePriceInput.classList.toggle('sale-neutral', isNeutral);
}

function updateQuotePlaceholders() {
    els.premiumInput.placeholder = '0.00';
    els.salePriceInput.placeholder = formatMoney(remainingValueCNY) || '0.00';
}

function syncQuoteFields(options = {}) {
    const { formatActive = false } = options;
    const premiumRaw = els.premiumInput.value.trim();
    const saleRaw = els.salePriceInput.value.trim();

    updateQuotePlaceholders();

    if (quoteLastEdited === 'sale') {
        const salePrice = parseQuoteValue(saleRaw);

        if (Number.isFinite(salePrice)) {
            const premium = salePrice - remainingValueCNY;
            els.premiumInput.value = formatMoney(premium);
            if (formatActive) els.salePriceInput.value = formatMoney(salePrice);
            updatePremiumTone(premium);
            updateSaleTone(false);
        } else {
            els.premiumInput.value = '';
            updatePremiumTone(NaN);
            updateSaleTone(true);
        }
        return;
    }

    const premium = premiumRaw === '' ? 0 : parseQuoteValue(els.premiumInput.value);

    if (Number.isFinite(premium)) {
        if (premiumRaw === '') {
            els.salePriceInput.value = '';
            updatePremiumTone(0);
            updateSaleTone(true);
            return;
        }

        const salePrice = remainingValueCNY + premium;
        els.salePriceInput.value = formatMoney(salePrice);
        if (formatActive) els.premiumInput.value = formatMoney(premium);
        updatePremiumTone(premium);
        updateSaleTone(premiumRaw === '' || premium === 0);
    } else {
        els.salePriceInput.value = '';
        updatePremiumTone(NaN);
        updateSaleTone(true);
    }
}

function debounce(func, wait) {
    let timeout;
    const debounced = function(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), wait);
    };
    debounced.cancel = () => clearTimeout(timeout);
    return debounced;
}

function initTheme() {
    if (localStorage.theme === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        document.documentElement.classList.add('dark');
        updateToggleUI(true);
    } else {
        document.documentElement.classList.remove('dark');
        updateToggleUI(false);
    }
}

function toggleTheme() {
    const isDark = document.documentElement.classList.toggle('dark');
    localStorage.theme = isDark ? 'dark' : 'light';
    updateToggleUI(isDark);
}

function updateToggleUI(isDark) {
    if (isDark) {
        els.themeToggleKnob.classList.add('translate-x-6');
        els.themeToggleKnob.classList.remove('translate-x-1');
    } else {
        els.themeToggleKnob.classList.remove('translate-x-6');
        els.themeToggleKnob.classList.add('translate-x-1');
    }
}

// 注意：函数名沿用历史命名（setCookie / getCookie），实际底层是 localStorage + 过期时间，
// 同时兼容旧版本可能写到 document.cookie 的数据。
function setCookie(name, value, hours) {
    const expiresAt = Date.now() + (hours * 60 * 60 * 1000);
    localStorage.setItem(name, JSON.stringify({ value, expiresAt }));
}

function getCookie(name) {
    const stored = localStorage.getItem(name);
    if (stored) {
        try {
            const parsed = JSON.parse(stored);
            if (!parsed.expiresAt || parsed.expiresAt > Date.now()) {
                return parsed.value || "";
            }
            localStorage.removeItem(name);
        } catch (e) {
            localStorage.removeItem(name);
        }
    }

    const cname = name + "=";
    const decodedCookie = decodeURIComponent(document.cookie);
    const ca = decodedCookie.split(';');
    for(let i = 0; i <ca.length; i++) {
        let c = ca[i];
        while (c.charAt(0) == ' ') {
            c = c.substring(1);
        }
        if (c.indexOf(cname) == 0) {
            return c.substring(cname.length, c.length);
        }
    }
    return "";
}

function formatDateForDisplay(value) {
    return value ? value.replace(/-/g, '/') : '--/--/--';
}

function syncDateDisplay(input) {
    const wrapper = input && input.parentElement;
    const display = wrapper && wrapper.querySelector('.date-display-value');
    if (!display) return;
    display.textContent = formatDateForDisplay(input.value);
}

function resetInputs() {
    localStorage.removeItem('vps_inputs');
    // getCookie 仍兼容旧版记录，防止刷新后又读到重置前的输入。
    document.cookie = 'vps_inputs=; Max-Age=0; path=/';
    document.getElementById('calcForm').reset();
    // 报价区在表单外。
    els.premiumInput.value = '';
    els.salePriceInput.value = '';
    quoteLastEdited = 'premium';
    [els.price, els.customRate, els.salePriceInput].forEach(validateNumberInput);
    hideRateLimitTip();
    initDates();
    updateCurrencySymbol();
    initRates();
    calculate();
    showToast('已重置输入');
}

function saveInputsToCookie() {
    const data = {
        price: els.price.value,
        currency: els.currency.value,
        cycle: Array.from(els.cycles).find(r => r.checked)?.value || "365",
        dueDate: els.dueDate.value,
        customRate: els.customRate.value,
        premium: els.premiumInput.value,
        salePrice: els.salePriceInput.value,
        quoteLastEdited
    };
    setCookie("vps_inputs", JSON.stringify(data), 0.5);
}

function loadInputsFromCookie() {
    const saved = getCookie("vps_inputs");
    if (saved) {
        try {
            const data = JSON.parse(saved);
            if(data.price) els.price.value = data.price;
            if(data.currency) els.currency.value = data.currency;
            if(data.dueDate) els.dueDate.value = data.dueDate;
            if(data.customRate) els.customRate.value = data.customRate;
            if(data.quoteLastEdited === 'sale' || data.quoteLastEdited === 'premium') {
                quoteLastEdited = data.quoteLastEdited;
                if (quoteLastEdited === 'sale' && data.salePrice) {
                    els.salePriceInput.value = data.salePrice;
                } else if (quoteLastEdited === 'premium' && data.premium && parseFloat(data.premium) !== 0) {
                    els.premiumInput.value = data.premium;
                }
            }
            if(data.cycle) {
                const radio = document.querySelector(`input[name="cycle"][value="${data.cycle}"]`);
                if(radio) radio.checked = true;
            }
            updateCurrencySymbol();
        } catch(e) { console.error("Cookie parse error", e); }
    }
}

async function initRates() {
    // 切换币种或重置后，忽略此前仍在途的汇率请求。
    rateVersion++;
    const base = els.currency.value;
    if (base === 'CNY') {
        finishRateUpdate(1, "1.0000");
        return;
    }

    const cacheKey = `vps_rate_${base}`;
    const cachedData = getCookie(cacheKey);

    if (cachedData) {
        try {
            const data = JSON.parse(cachedData);
            finishRateUpdate(data.rate, data.rate.toFixed(4));
        } catch (e) {
            manualRefreshRate(false);
        }
    } else {
        manualRefreshRate(false);
    }
}

async function manualRefreshRate(isUserClick = true) {
    const base = els.currency.value;
    if (base === 'CNY') return;

    const limitKey = "vps_refresh_limit";
    const rawLimit = getCookie(limitKey);
    let limitData = { count: 0, resetTime: Date.now() + 12*3600*1000 };

    if (rawLimit) {
        try {
            const parsed = JSON.parse(rawLimit);
            if (parsed.resetTime && Date.now() < parsed.resetTime) {
                limitData = parsed;
            } else {
                limitData = { count: 0, resetTime: Date.now() + RATE_CACHE_HOURS*3600*1000 };
            }
        } catch(e) {}
    }

    if (isUserClick) {
        if (limitData.count >= MANUAL_REFRESH_LIMIT) {
            showRateLimitTip();
            return;
        }
        limitData.count++;
        const hoursLeft = (limitData.resetTime - Date.now()) / (1000*3600);
        setCookie(limitKey, JSON.stringify(limitData), Math.max(0.1, hoursLeft));
    }

    await fetchExchangeRate();
}

async function fetchExchangeRate() {
    const version = rateVersion;
    const base = els.currency.value;
    els.refreshIcon.classList.add('spin');
    els.apiRateDisplay.textContent = "刷新中";

    try {
        const response = await fetch(API_URL);
        const data = await response.json();
        if (version !== rateVersion) return;
        
        if (data.result === "success") {
            const baseInCNY = data.rates && data.rates[base];
            if (typeof baseInCNY === 'number' && baseInCNY > 0 && Number.isFinite(baseInCNY)) {
                const rate = 1 / baseInCNY;
                finishRateUpdate(rate, rate.toFixed(4));
                
                const cacheData = JSON.stringify({ rate: rate, time: Date.now() });
                setCookie(`vps_rate_${base}`, cacheData, RATE_CACHE_HOURS);
                if (localStorage.getItem('vps_inputs')) saveInputsToCookie();
            } else {
                throw new Error("Invalid rate value");
            }
        } else {
            throw new Error("API Error");
        }
    } catch (error) {
        if (version !== rateVersion) return;
        console.error(error);
        els.apiRateDisplay.textContent = "汇率刷新";
        els.refreshIcon.classList.remove('spin');
        showToast("获取汇率失败");
    }
}

function finishRateUpdate(rate, text) {
    els.customRate.value = rate.toFixed(4);
    els.apiRateDisplay.textContent = "汇率刷新";
    els.refreshIcon.classList.remove('spin');
    calculate();
}

function showRateLimitTip() {
    els.rateLimitTip.classList.add('show');
    if (rateLimitTimer) clearTimeout(rateLimitTimer);
    rateLimitTimer = setTimeout(() => {
        hideRateLimitTip();
    }, 2000);
}

function hideRateLimitTip() {
    els.rateLimitTip.classList.remove('show');
    if (rateLimitTimer) {
        clearTimeout(rateLimitTimer);
        rateLimitTimer = null;
    }
}

function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    setTimeout(() => {
        els.toast.classList.remove('show');
    }, 2000);
}

function getBlackFriday(year) {
    const novemberFirst = new Date(year, 10, 1);
    const firstThursday = 1 + ((4 - novemberFirst.getDay() + 7) % 7);
    const thanksgivingDay = firstThursday + 21;
    return new Date(year, 10, thanksgivingDay + 1);
}

function getNextBlackFriday(date) {
    const currentYearBlackFriday = getBlackFriday(date.getFullYear());
    return date.getTime() < currentYearBlackFriday.getTime()
        ? currentYearBlackFriday
        : getBlackFriday(date.getFullYear() + 1);
}

function initDates() {
    const now = new Date();
    els.tradeDate.value = formatDate(now);
    syncDateDisplay(els.tradeDate);
    if (els.dueDate.value) {
        syncDateDisplay(els.dueDate);
        return;
    }
    const targetDueDate = getNextBlackFriday(now);
    els.dueDate.value = formatDate(targetDueDate);
    syncDateDisplay(els.dueDate);
}

function formatDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function updateCurrencySymbol() {
    const code = els.currency.value;
    const sym = currencySymbols[code] || code;
    els.symbolDisplay.textContent = sym;
    // Dynamically adjust input left padding to prevent symbol/text overlap
    requestAnimationFrame(() => {
        const symRect = els.symbolDisplay.getBoundingClientRect();
        const inputRect = els.price.getBoundingClientRect();
        const neededPad = symRect.right - inputRect.left + 6;
        els.price.style.paddingLeft = Math.max(neededPad, 32) + 'px';
    });
}

function calculate() {
    const priceRaw = parseFloat(els.price.value);
    const rateRaw = parseFloat(els.customRate.value);
    const price = Number.isFinite(priceRaw) && priceRaw >= 0 ? priceRaw : 0;
    const rate = Number.isFinite(rateRaw) && rateRaw > 0 ? rateRaw : 0;
    const due = new Date(els.dueDate.value);
    const trade = new Date(els.tradeDate.value);

    let cycleDays = 365;
    for (const radio of els.cycles) {
        if (radio.checked) { cycleDays = parseInt(radio.value); break; }
    }

    const totalCNY = price * rate;
    els.priceCNYPreview.textContent = `≈${totalCNY.toFixed(2)}元`;

    // 空 / 非法日期：清空结果区，给出占位提示
    if (isNaN(due.getTime()) || isNaN(trade.getTime())) {
        remainingValueCNY = 0;
        setFinalValueDisplay('0.00');
        els.originalCurrencyValue.textContent = '请填写到期日 / 交易日';
        els.daysRemaining.textContent = '--';
        els.progressBar.style.width = '0%';
        els.progressText.textContent = '--';
        syncQuoteFields();
        return;
    }

    const diffTime = due - trade;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    const dailyPrice = cycleDays > 0 ? price / cycleDays : 0;

    let valOrig = 0, valCNY = 0;

    if (diffDays > 0) {
        valOrig = dailyPrice * diffDays;
        valCNY = valOrig * rate;
    }

    // 进度条语义：当前续费周期内的「剩余比例」，文案显示按总剩余天数 / 周期取整。
    let progressPct;
    let displayProgressPct;
    if (diffDays <= 0) {
        progressPct = 0;
        displayProgressPct = 0;
    } else if (diffDays >= cycleDays) {
        progressPct = 100;
        displayProgressPct = Math.round((diffDays / cycleDays) * 100);
    } else {
        displayProgressPct = Math.max(1, Math.round((diffDays / cycleDays) * 100));
        progressPct = displayProgressPct;
    }

    els.progressBar.style.width = `${progressPct}%`;
    remainingValueCNY = valCNY;
    setFinalValueDisplay(valCNY.toFixed(2));
    els.originalCurrencyValue.textContent = `≈ ${valOrig.toFixed(2)} ${els.currency.value}`;
    els.daysRemaining.textContent = diffDays > 0 ? diffDays : '0';
    els.progressText.textContent = `${displayProgressPct}%`;
    syncQuoteFields();
}

function setFinalValueDisplay(value) {
    els.finalValue.textContent = value;
    const numericLength = value.replace(/[^0-9]/g, '').length;
    const isLongValue = numericLength >= 7;
    els.finalValue.classList.toggle('final-value-long', isLongValue);
    els.finalValue.closest('.result-amount-row')?.classList.toggle('final-value-row-long', isLongValue);
}

function copyResult() {
    const price = els.price.value || "0";
    const currency = els.currency.value;
    const rate = els.customRate.value || "0";
    const days = els.daysRemaining.textContent;
    const valCNY = els.finalValue.textContent;
    const valOrig = els.originalCurrencyValue.textContent.replace('≈', '').trim().split(' ')[0];
    const premium = els.premiumInput.value || '0.00';
    const salePrice = els.salePriceInput.value || valCNY;
    const tradeDate = els.tradeDate.value;
    const dueDate = els.dueDate.value;
    
    let cycleText = "年付";
    for (const radio of els.cycles) {
        if (radio.checked) { 
            cycleText = radio.parentElement.innerText.trim();
            break; 
        }
    }

    const cnyPrice = (parseFloat(price) * parseFloat(rate)).toFixed(2);
    const md = `## 🐔 VPS 剩余价值
- 📅 交易日期：${tradeDate}
- 💹 外币汇率：1 ${currency} ≈ ${rate} CNY
- 💰 续费价格：${price} ${currency}/${cycleText}（约 ${cnyPrice} 元）
- ⏳ 剩余天数：${days}天（${dueDate} 到期）
- 💎 剩余价值：${valCNY}元（约 ${valOrig} ${currency}）
- 🧾 溢价 / 总价：${premium}元 / ${salePrice}元`;

    copyTextToClipboard(md, flashCopyButton);
}

function copyTextToClipboard(text, done, failed = done) {
    const fallbackCopy = () => {
        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.setAttribute('readonly', '');
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.select();
        let copied = false;
        try { copied = document.execCommand("copy"); } catch (_) {}
        document.body.removeChild(textArea);
        if (copied) done();
        else failed();
    };

    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(done, fallbackCopy);
    } else {
        fallbackCopy();
    }
}

function copyFinalValueAmount() {
    const amount = els.finalValue.textContent.trim();
    if (!amount) return;
    copyTextToClipboard(amount, flashAmountCopyTip);
}

function flashAmountCopyTip() {
    if (!els.amountCopyTip) return;
    els.amountCopyTip.classList.add('show');
    clearTimeout(flashAmountCopyTip._t);
    flashAmountCopyTip._t = setTimeout(() => {
        els.amountCopyTip.classList.remove('show');
    }, 1500);
}

function flashCopyButton() {
    const btn = document.getElementById('copyBtn');
    if (!btn) return;
    const label = btn.querySelector('span');
    const originalText = label ? label.textContent : '';
    btn.classList.add('btn-copied');
    if (label) label.textContent = '已复制 ✓';
    clearTimeout(flashCopyButton._t);
    flashCopyButton._t = setTimeout(() => {
        btn.classList.remove('btn-copied');
        if (label) label.textContent = originalText;
    }, 1500);
}

const modal = {
    el: document.getElementById('imageModal'),
    img: document.getElementById('generatedImage'),
    loading: document.getElementById('modalLoading'),
    actions: document.getElementById('modalActions'),
    openSvg: document.getElementById('openSvgLink'),
    link: '',
    still: null,
};

function getSvgLink() {
    const r = els.price.value || '0', fx = els.customRate.value;
    const s = els.tradeDate.value, e = els.dueDate.value;
    if (s.length !== 10 || e.length !== 10 || r < 0 || fx <= 0 || !Number.isFinite(r * fx)
        || !Number.isFinite(remainingValueCNY)) return '';
    const params = new URLSearchParams({
        r, c: els.currency.value, t: document.querySelector('[name="cycle"]:checked').value, s, e, fx,
    });
    if (document.documentElement.classList.contains('dark')) params.set('theme', 'night');
    if (Number(els.premiumInput.value)) {
        params.set('p', els.premiumInput.value);
        params.set('a', els.salePriceInput.value);
    }
    // v 仅随分享图模板变更递增，保持同一张图的缓存有效。
    return `${location.origin}/card.svg?${params}&v=3`;
}

function copyShareLink({ currentTarget: button }) {
    const md = button.id === 'copyMdBtn';
    const { link, still } = modal;
    const text = md ? `![🐔 VPS 剩余价值](${link})` : link;
    const label = button.querySelector('span');
    copyTextToClipboard(text, () => {
        if (modal.still !== still) return;
        label.textContent = '已复制 ✓';
        if (!md) {
            modal.openSvg.href = link;
            return;
        }
        clearTimeout(button.timer);
        button.timer = setTimeout(() => { label.textContent = '复制 MD 格式'; }, 1500);
    }, () => window.prompt('请手动复制', text));
}

const svgSource = svg => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

async function downloadWebp({ currentTarget: button }) {
    const label = button.querySelector('span');
    button.disabled = true;
    label.textContent = '生成中…';
    try {
        // 直接绘制静止版，避免在进度条刚开始播放时截到 0%。
        const image = new Image();
        image.src = svgSource(modal.still());
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth * 2;
        canvas.height = image.naturalHeight * 2;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        let blob = await new Promise(resolve => canvas.toBlob(resolve, SHARE_IMAGE_MIME_TYPE, SHARE_IMAGE_QUALITY));
        // 部分 WebKit 版本会回退到 PNG，仅这时加载 WebP 编码器。
        if (blob?.type !== SHARE_IMAGE_MIME_TYPE) {
            const { encode } = await import('@stacksjs/ts-webp');
            const { width, height } = canvas;
            const data = new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer);
            blob = new Blob([encode({ width, height, data }, { lossless: true })], { type: SHARE_IMAGE_MIME_TYPE });
        }
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'VPS-剩余价值.webp';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
        label.textContent = '下载 WebP';
    } catch (error) {
        console.error(error);
        label.textContent = '重试下载';
    } finally {
        button.disabled = false;
    }
}

function closeImageModal() {
    modal.link = '';
    modal.still = null;
    modal.el.classList.remove('opacity-100');
    clearTimeout(modal.closeTimer);
    modal.closeTimer = setTimeout(() => {
        modal.el.classList.add('hidden');
        modal.img.classList.add('hidden');
        modal.actions.classList.add('hidden');
        modal.loading.classList.remove('hidden');
        modal.img.removeAttribute('src');
    }, 300);
}

// Close modal on background click
modal.el.addEventListener('click', (e) => {
    if (e.target === modal.el) closeImageModal();
});

async function generateImage() {
    const link = getSvgLink();
    if (!link) return showToast('请检查金额、汇率和日期');
    clearTimeout(modal.closeTimer);
    modal.link = link;
    modal.openSvg.removeAttribute('href');
    document.querySelector('#copySvgBtn span').textContent = '复制 SVG 链接';
    modal.el.classList.remove('hidden');
    void modal.el.offsetWidth;
    modal.el.classList.add('opacity-100');
    try {
        const { readCardParams, renderCard } = await import('./card.js');
        if (modal.link !== link) return;
        const card = readCardParams(new URL(link).searchParams);
        if (!card) throw new Error('无效的分享参数');
        modal.img.src = svgSource(renderCard(card));
        await modal.img.decode();
        if (modal.link !== link) return;
        modal.still = () => renderCard(card, false);
        modal.loading.classList.add('hidden');
        modal.img.classList.remove('hidden');
        modal.actions.classList.remove('hidden');
    } catch (error) {
        if (modal.link !== link) return;
        console.error(error);
        closeImageModal();
        showToast('图片生成失败，请检查输入');
    }
}

// 用 addEventListener 绑定（替代 inline onclick），保持 HTML 与逻辑解耦
function bindActionButtons() {
    const map = [
        ['copyBtn', copyResult],
        ['imgBtn', generateImage],
        ['copyMdBtn', copyShareLink],
        ['copySvgBtn', copyShareLink],
        ['downloadWebpBtn', downloadWebp],
        ['closeImageModalBtn', closeImageModal],
    ];
    for (const [id, fn] of map) {
        const el = document.getElementById(id);
        if (el) el.addEventListener('click', fn);
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindActionButtons);
} else {
    bindActionButtons();
}

