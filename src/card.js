import { cycles } from './cycles.js';
const currencies = {
    CNY: '¥', USD: '$', EUR: '€', GBP: '£', JPY: '¥', KRW: '₩',
    AUD: 'A$', HKD: 'HK$', TWD: 'NT$', CAD: 'C$', SGD: 'S$',
};

function validDate(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
        && new Date(value).toISOString().slice(0, 10) === value;
}

// SVG 只插入已转换的数字、日期和白名单内的文本。
export function readCardParams(params) {
    const number = key => {
        const raw = params.get(key);
        return raw?.trim() ? Number(raw) : NaN;
    };
    const price = number('r');
    const rate = number('fx');
    const cycle = number('t');
    const currency = params.get('c');
    const start = params.get('s');
    const end = params.get('e');
    const dark = params.get('theme') === 'night';

    if (!Object.hasOwn(currencies, currency) || !cycles[cycle] || !validDate(start) || !validDate(end)
        || !(price >= 0 && rate > 0) || !Number.isFinite(price * rate)) return null;

    const days = Math.max(0, (Date.parse(end) - Date.parse(start)) / 86400000);
    const original = price / cycle * days;
    const value = original * rate;
    // 两个报价在页面上分别保留两位小数，重新推算可能差一分钱。
    const sale = params.has('a') ? number('a') : value;
    const premium = params.has('p') ? number('p') : sale - value;
    if (![original, value, premium, sale].every(Number.isFinite)) return null;
    if (Math.abs(sale - value - premium) > 0.01) return null;
    return { price, rate, cycle, currency, start, end, dark, days, original, value, premium, sale };
}

// 图标沿用计算器的配色，使用简化路径。
export function renderCard({ price, rate, cycle, currency, start, end, dark, days, original, value, premium, sale }, animated = true) {
    const ink = dark ? '#e4e4e7' : '#1e293b';
    const muted = dark ? '#9999a5' : '#64748b';
    const soft = dark ? '#80808d' : '#8998ad';
    const panel = dark ? '#22222a' : '#f6f8fa';
    const line = dark ? '#3a3a42' : '#dfe4ec';
    const amber = dark ? '#fbbf24' : '#f59e0b';
    const cycleColor = dark ? cycles[cycle].dark : cycles[cycle].light;
    const green = dark ? '#34d399' : '#059669';
    const red = dark ? '#f87171' : '#dc2626';
    const violet = dark ? '#c4b5fd' : '#6d28d9';
    const icons = {
        renewal: [dark ? '#60a5fa' : '#2563eb', `<path d="M6 1h7q7 0 5.8 6T11 14H8l-1 6H3zm14 6q-1 8-9 8H9l-1.4 8h4l.8-5H14q7 0 7.3-7.5Q21.5 8 20 7"/>`],
        cycle: [dark ? '#22d3ee' : '#0891b2', `<circle cx="12" cy="12" r="12"/><path d="M12 6v6l3 3" fill="none" stroke="${panel}" stroke-width="3" stroke-linecap="round"/>`],
        rate: ['none', `<path d="M3 17l6-6 4 4 8-8m-7 0h7v7" stroke="#22c55e" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`],
        due: [dark ? '#60a5fa' : '#3b82f6', `<path fill-rule="evenodd" d="M2 2h4V0h3v2h6V0h3v2h4q2 0 2 2v18q0 2-2 2H2q-2 0-2-2V4q0-2 2-2M3 5v3h18V5h-3v1h-3V5H9v1H6V5z"/>`],
        trade: [dark ? '#a78bfa' : '#7c3aed', `<path fill-rule="evenodd" d="M0 2Q0 0 2 0H12L24 12 12 24 0 12ZM4.5 7.5a3 3 0 1 0 6 0 3 3 0 1 0-6 0"/>`],
        value: [green, `<path d="M3 3h18a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm10 10v-1h3v-2h-2.586l2.122-2.121-1.415-1.415L12 8.586 9.879 6.464 8.464 7.88 10.586 10H8v2h3v1H8v2h3v2h2v-2h3v-2h-3z"/>`],
        days: ['none', `<path fill="#f59e0b" d="M7 3h10q0 4-5 7-5-3-5-7"/><path fill="#3b82f6" d="M7 21h10q0-4-5-7-5 3-5 7"/><path stroke="#78716c" stroke-width="1.3" d="M6 3h12M6 21h12"/>`],
        premium: ['none', `<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>`],
        sale: ['none', `<path d="M6 7h12M8 12h8M10 17h4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`],
    };
    const label = (key, text, x, y, size = 14) => {
        const [fill, paths] = icons[key];
        return `<g transform="translate(${x} ${y})" fill="${muted}" font-size="13" font-weight="700">
            <g transform="translate(7 -5) scale(${size / 24})" fill="${fill}" color="${soft}">
                <g class="${key}-icon"><g transform="translate(-12 -12)">${paths}</g></g>
            </g>
            <text x="19">${text}</text>
        </g>`;
    };
    const percent = days ? Math.max(1, Math.round(days / cycle * 100)) : 0;
    const barX = 556 + Math.min(String(days).length, 4) * 10;
    const trackWidth = 696 - barX;
    const barWidth = trackWidth * Math.min(100, percent) / 100;
    const showQuote = Number(premium.toFixed(2)) !== 0;
    const fit = (text, size, width) => Math.min(size, Math.floor(width / (String(text).length * 0.66)));
    const symbol = currencies[currency];
    const converted = `≈ ${(price * rate).toFixed(2)}元`;
    const priceSize = fit(`${symbol} ${price}`, 22, 110);
    const amount = value.toFixed(2);
    const amountSize = fit(amount, 68, 286);
    const equivalent = `≈ ${original.toFixed(2)} ${currency}`;
    // 裁切数字列，逐帧切换百分比。最多 40 步，跨周期也不会生成超长 SVG。
    const steps = animated ? Math.min(percent, 40) : 0;
    const frames = Array.from({ length: steps }, (_, i) =>
        `<text y="${(i - steps) * 20}">${Math.round(percent * i / steps)}%</text>`).join('');
    const field = (x, y, width, height) =>
        `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="7" fill="${dark ? '#1d1d22' : 'white'}" fill-opacity="${dark ? 1 : '.62'}" stroke="${dark ? '#3f3f46' : '#94a3b8'}" stroke-opacity="${dark ? 1 : '.38'}"/>`;
    const quote = (x, key, title, number, color) => `
        ${label(key, title, x, 290, 15)}
        <rect x="${x}" y="300" width="148" height="36" rx="7" fill="white" fill-opacity="${dark ? '.05' : '.55'}" stroke="${color}" stroke-opacity=".28"/>
        <text x="${x + 11}" y="324" font-weight="700" font-size="${fit(number, 17, 113)}" fill="${color}"><tspan fill="${soft}" font-size="12">¥ </tspan><tspan dx="3">${number}</tspan></text>`;

    return `<svg xmlns="http://www.w3.org/2000/svg" width="704" height="380" viewBox="0 0 704 380"
        font-family="system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Arial, Noto Sans, sans-serif" font-size="16" font-weight="500" fill="${ink}">
    <title>VPS 剩余价值 ¥ ${amount}，剩余 ${days} 天</title>
    <style>
        text { font-variant-numeric: tabular-nums lining-nums; font-kerning: normal; }
        @media (min-width: 704px) { .credit { font-size: 12px; } }
        a:hover, a:focus { fill: #f59e0b; }
        ${animated ? `@media (prefers-reduced-motion: no-preference) {
            .shine,.days-icon,.bar-light { animation: shine 10s ease-in-out infinite; }
            .days-icon { animation-name: turn; }
            .bar-light { animation-name: travel; }
            .fill { animation: grow 10s linear infinite; }
            .count { animation: count 10s steps(${steps || 1}) infinite; }
        }
        @keyframes grow { from { transform: scaleX(0) } 12.5%, to { transform: scaleX(1) } }
        @keyframes count { from { transform: translateY(${steps * 20}px) } 12.5%, to { transform: translateY(0) } }
        @keyframes shine {
            0% { transform: translateX(-80px); opacity: 0; }
            3%, 10% { opacity: .55; }
            13%, 100% { transform: translateX(400px); opacity: 0; }
        }
        @keyframes turn {
            0%, 6% { transform: rotate(0); }
            8% { transform: rotate(-14deg); }
            14% { transform: rotate(372deg); }
            16%, 100% { transform: rotate(360deg); }
        }
        @keyframes travel {
            0%, 13% { transform: translateX(-50px); opacity: 0; }
            15%, 18% { opacity: .9; }
            20%, 100% { transform: translateX(${barWidth}px); opacity: 0; }
        }` : ''}
    </style>
    <defs>
        <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M24 0H0V24" fill="none" stroke="${ink}" stroke-opacity=".1"/>
        </pattern>
        <linearGradient id="paper" x2="0" y2="1"><stop stop-color="${dark ? '#16161a' : '#fafafb'}"/><stop offset="1" stop-color="${dark ? '#0b0b0e' : '#f0f0f4'}"/></linearGradient>
        <linearGradient id="progress"><stop stop-color="#d97706"/><stop offset="1" stop-color="#fbbf24"/></linearGradient>
        <linearGradient id="gold" x2="0" y2="1"><stop offset=".1" stop-color="#fff9ed"/><stop offset=".9" stop-color="#fbbf24"/></linearGradient>
        <linearGradient id="glint"><stop stop-color="white" stop-opacity="0"/><stop offset=".5" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>
        <filter id="glow" x="-30%" y="-80%" width="160%" height="260%"><feDropShadow dx="0" dy="0" stdDeviation="10" flood-color="#f59e0b" flood-opacity=".35"/></filter>
        <filter id="shadow" x="-10%" y="-20%" width="120%" height="140%"><feDropShadow dx="0" dy="6" stdDeviation="9" flood-color="${dark ? '#000' : '#0f172a'}" flood-opacity="${dark ? '.42' : '.13'}"/></filter>
        <clipPath id="card"><rect x="20" y="64" width="664" height="296" rx="20"/></clipPath>
        <clipPath id="digits"><use href="#amount"/></clipPath>
        <clipPath id="filled"><rect width="${barWidth}" height="6" rx="3"/></clipPath>
    </defs>
    <rect width="704" height="380" fill="url(#paper)"/>
    <rect width="704" height="380" fill="url(#grid)"/>
    <text x="28" y="44" font-size="27" font-weight="700" fill="${dark ? '#a1a1aa' : '#475569'}">🐔 VPS 剩余价值</text>
    <text class="credit" x="676" y="40" text-anchor="end" font-size="9" font-weight="400" fill="${dark ? '#52525b' : '#94a3b8'}"><a href="https://github.com/verkyer/vps-jsq" target="_blank" rel="noopener noreferrer">VPS-JSQ</a> v1.5.0a</text>
    <rect x="20" y="64" width="664" height="296" rx="20" fill="${dark ? '#242429' : '#fcfcfe'}" filter="url(#shadow)"/>
    <g clip-path="url(#card)">
        <rect x="20" y="64" width="284" height="296" fill="${panel}"/>
        <path d="M304 64V360M48 174H276" stroke="${line}"/>
    </g>
    <rect x="20" y="64" width="664" height="296" rx="20" fill="none" stroke="white" stroke-opacity="${dark ? '.1' : '.9'}"/>
    ${label('renewal', '续费', 48, 105)}
    ${field(48, 116, 228, 40)}
    <text x="60" y="${136 + Math.round(priceSize * .36)}" font-size="${priceSize}" font-weight="600"><tspan fill="${soft}" font-size="${Math.min(17, priceSize)}" font-weight="500">${symbol} </tspan>${price}<tspan dx="6" fill="${muted}" font-size="${fit(converted, 13, 88)}" font-weight="500">${converted}</tspan></text>
    ${label('cycle', '付款周期', 48, 205, 13)}
    ${label('rate', `汇率 · ${currency}`, 172, 205, 16)}
    <rect x="67" y="217" width="54" height="25" rx="6" fill="${cycleColor}" fill-opacity=".10" stroke="${cycleColor}" stroke-opacity=".55"/>
    <text x="94" y="235" text-anchor="middle" font-size="14" font-weight="700" fill="${cycleColor}">${cycles[cycle].name}</text>
    <text x="179" y="235" text-anchor="middle" font-weight="400" fill="${soft}">¥</text>
    <text x="191" y="235" font-size="${fit(rate, 16, 84)}" font-weight="700" fill="${amber}">${rate}</text>
    <path d="M172 242.5H276" stroke="${dark ? '#52525b' : '#94a3b8'}"/>
    ${label('due', '到期日期', 48, 290, 13)}
    ${label('trade', '交易日期', 172, 290, 13)}
    ${field(48, 300, 104, 36)}
    ${field(172, 300, 104, 36)}
    <text x="100" y="323" text-anchor="middle" font-size="14">${end.replaceAll('-', '/')}</text>
    <text x="224" y="323" text-anchor="middle" font-size="14">${start.replaceAll('-', '/')}</text>
    <g transform="translate(-96 ${showQuote ? 0 : 39})">
        ${label('value', '剩余价值', 677, 105, 16)}
        <g filter="${dark ? 'url(#glow)' : 'none'}">
            <text id="amount" x="748" y="175" text-anchor="end" font-weight="700" font-size="${amountSize}" fill="${dark ? 'url(#gold)' : amber}"><tspan fill="${muted}" font-size="${Math.min(29, amountSize)}" font-weight="300">¥ </tspan>${amount}</text>
        </g>
        <g clip-path="url(#digits)">
            <g transform="translate(432 110) skewX(-18)"><rect class="shine" width="80" height="74" fill="url(#glint)" opacity="0"/></g>
        </g>
        <text x="748" y="202" text-anchor="end" font-weight="700" font-size="${fit(equivalent, 13, 316)}" fill="${muted}">${equivalent}</text>
        <path d="M432 221H748" stroke="${line}"/>
        ${label('days', '剩余天数', 432, 251, 16)}
        <text x="512" y="251" font-size="${fit(days, 15, 41)}" font-weight="600" fill="${soft}">${days}<tspan dx="4" font-size="10" font-weight="700">DAYS</tspan></text>
        <g transform="translate(${barX} 243)">
            <rect width="${trackWidth}" height="6" rx="3" fill="${line}"/>
            <g class="fill" clip-path="url(#filled)">
                <rect width="${barWidth}" height="6" rx="3" fill="url(#progress)"/>
                <rect class="bar-light" width="50" height="6" fill="url(#glint)" opacity="0"/>
            </g>
        </g>
        <svg x="698" y="236" width="52" height="20" viewBox="-50 -15 52 20" overflow="hidden" font-size="${fit(percent + '%', 13, 42)}" text-anchor="end" font-weight="700" fill="${amber}">
            <g class="count">${frames}<text>${percent}%</text></g>
        </svg>
        ${showQuote ? quote(432, 'premium', '溢价', premium.toFixed(2), premium > 0 ? green : red)
            + quote(600, 'sale', '总价', sale.toFixed(2), violet) : ''}
    </g>
</svg>`;
}

export function cardResponse(url, method) {
    if (url.pathname !== '/card.svg') return null;
    if (method !== 'GET' && method !== 'HEAD') {
        return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const card = readCardParams(url.searchParams);
    if (!card) return new Response(null, { status: 400 });
    return new Response(method === 'HEAD' ? null : renderCard(card), {
        headers: {
            'Content-Type': 'image/svg+xml; charset=utf-8',
            'Cache-Control': 'public, max-age=31536000, immutable',
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
        },
    });
}
