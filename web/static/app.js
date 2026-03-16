/**
 * Twin Platform — Standalone SPA
 *
 * Hash-based routing:
 *   #/                    → index (all twins)
 *   #/twins/<name>        → list
 *   #/twins/<name>/<id>   → detail
 */

// ── State ──────────────────────────────────────────────
let API_BASE = localStorage.getItem('twin_api_base') || 'http://127.0.0.1:5003/api';
let schemasCache = null;       // { name: schema_summary }
let schemaDetailCache = {};    // { name: full_schema }
let editingId = null;
let deletingId = null;
let currentTwin = null;        // current twin name in list/detail view
let currentFormSubmit = null;  // callback for modal form

document.getElementById('apiBaseInput').value = API_BASE;

// ── API helpers ────────────────────────────────────────
async function api(path, opts = {}) {
    const url = `${API_BASE}${path}`;
    const resp = await fetch(url, {
        ...opts,
        headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    return resp.json();
}

function updateApiBase(val) {
    API_BASE = val.replace(/\/+$/, '');
    localStorage.setItem('twin_api_base', API_BASE);
    schemasCache = null;
    schemaDetailCache = {};
    route();
}

async function checkApi() {
    const el = document.getElementById('apiStatus');
    try {
        const r = await api('/schema');
        if (r.success) {
            el.textContent = `Connected · ${r.data.length} twins`;
            el.className = 'text-[10px] text-emerald-600';
        } else throw 0;
    } catch {
        el.textContent = 'Disconnected';
        el.className = 'text-[10px] text-red-500';
    }
}

async function getSchemas() {
    if (schemasCache) return schemasCache;
    const r = await api('/schema');
    if (r.success) schemasCache = r.data;
    return schemasCache || [];
}

async function getSchema(name) {
    if (schemaDetailCache[name]) return schemaDetailCache[name];
    const r = await api(`/schema/${name}`);
    if (r.success) schemaDetailCache[name] = r.data;
    return schemaDetailCache[name];
}

// ── Routing ────────────────────────────────────────────
function navigate(path) {
    window.location.hash = path;
}

function route() {
    const hash = window.location.hash.slice(1) || '/';
    const parts = hash.split('/').filter(Boolean);

    document.querySelectorAll('[data-page]').forEach(el => el.classList.remove('active'));

    if (parts[0] === 'twins' && parts[2]) {
        showPage('detail');
        renderDetail(parts[1], parseInt(parts[2]));
    } else if (parts[0] === 'twins' && parts[1]) {
        showPage('list');
        renderList(parts[1]);
    } else {
        showPage('index');
        renderIndex();
    }
    checkApi();
}

function showPage(name) {
    document.querySelectorAll('[data-page]').forEach(el => el.classList.remove('active'));
    document.querySelector(`[data-page="${name}"]`).classList.add('active');
}

window.addEventListener('hashchange', route);
window.addEventListener('load', route);

// ── Breadcrumb ─────────────────────────────────────────
function setBreadcrumb(items) {
    const el = document.getElementById('breadcrumb');
    el.innerHTML = items.map((item, i) => {
        const isLast = i === items.length - 1;
        const sep = i > 0 ? '<span class="text-gray-300 mx-1">/</span>' : '';
        if (isLast) return `${sep}<span class="text-gray-900 font-medium">${item.label}</span>`;
        return `${sep}<a href="#${item.href}" class="text-gray-500 hover:text-gray-900 px-2 py-1 rounded-md hover:bg-gray-100 transition-default">${item.label}</a>`;
    }).join('');
}

// ── Shared utilities ───────────────────────────────────
function visibleFields(fields) {
    return Object.entries(fields || {}).filter(([_, f]) => !f.hidden);
}

function fmtValue(val, f) {
    if (val === null || val === undefined || val === '') return '<span class="text-gray-300">—</span>';
    if (f && f.type === 'enum' && f.options) {
        const opt = f.options.find(o => o.value === val);
        return `<span class="inline-flex items-center rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] font-medium text-gray-700">${opt ? (opt.label || val) : val}</span>`;
    }
    if (f && (f.type === 'decimal' || f.type === 'number')) {
        return `<span class="font-mono text-xs tabular-nums">${val}</span>`;
    }
    return String(val);
}

function typeBadge(type) {
    if (type === 'entity') return '<span class="inline-flex items-center rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 ring-1 ring-blue-600/10 ring-inset">entity</span>';
    return '<span class="inline-flex items-center rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 ring-1 ring-emerald-600/10 ring-inset">activity</span>';
}

function modeBadge(schema) {
    const mode = (schema.state_stream || {}).mode || schema.mode || 'versioned';
    return `<span class="inline-flex items-center rounded-md bg-gray-50 px-1.5 py-0.5 text-[10px] font-medium text-gray-600 ring-1 ring-gray-500/10 ring-inset">${mode}</span>`;
}

function getMode(schema) {
    return (schema.state_stream || {}).mode || schema.mode || 'versioned';
}

// ── Modal ──────────────────────────────────────────────
function openModal(title, fieldsHtml, onSubmit) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('formFields').innerHTML = fieldsHtml;
    currentFormSubmit = onSubmit;
    document.getElementById('modalOverlay').classList.remove('hidden');
}

function closeModal() {
    document.getElementById('modalOverlay').classList.add('hidden');
    currentFormSubmit = null;
}

async function submitForm(e) {
    e.preventDefault();
    if (currentFormSubmit) await currentFormSubmit();
}

function collectFormData(fields, related) {
    const fd = new FormData(document.getElementById('modalForm'));
    const body = {};
    fd.forEach((v, k) => { if (v !== '') body[k] = v; });
    Object.entries(fields || {}).forEach(([k, f]) => {
        if (body[k] !== undefined && (f.type === 'number' || f.type === 'decimal')) body[k] = Number(body[k]);
    });
    if (related) related.forEach(r => { if (body[r.key]) body[r.key] = Number(body[r.key]); });
    return body;
}

function fieldInput(name, label, type, value, required, extra = '') {
    return `<div>
        <label class="block text-xs font-medium text-gray-700 mb-1.5">${label}</label>
        <input name="${name}" value="${value ?? ''}" type="${type}"${extra} ${required ? 'required' : ''}
            class="w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-gray-400 focus:ring-1 focus:ring-gray-400 focus:outline-none transition-default"/>
    </div>`;
}

function buildFormHtml(fields, related, data, isEdit) {
    let html = '';
    // Related entity fields (only for new activity)
    if (related && related.length && !isEdit) {
        related.forEach(r => {
            html += fieldInput(r.key, r.label || r.key, 'number', data ? data[r.key] : '', true);
        });
    }
    visibleFields(fields).forEach(([key, f]) => {
        const val = data ? (data[key] ?? '') : (f.default_value ?? '');
        if (f.type === 'enum' && f.options) {
            const opts = f.options.map(o => `<option value="${o.value}" ${o.value == val ? 'selected' : ''}>${o.label || o.value}</option>`).join('');
            html += `<div>
                <label class="block text-xs font-medium text-gray-700 mb-1.5">${f.label || key}</label>
                <select name="${key}" class="w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:border-gray-400 focus:ring-1 focus:ring-gray-400 focus:outline-none transition-default">${opts}</select>
            </div>`;
        } else if (f.type === 'text') {
            html += `<div>
                <label class="block text-xs font-medium text-gray-700 mb-1.5">${f.label || key}</label>
                <textarea name="${key}" rows="3" class="w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-gray-400 focus:ring-1 focus:ring-gray-400 focus:outline-none transition-default">${val}</textarea>
            </div>`;
        } else {
            const inputType = (f.type === 'number' || f.type === 'decimal') ? 'number' : f.type === 'date' ? 'date' : 'text';
            const step = f.type === 'decimal' ? ' step="0.01"' : '';
            html += fieldInput(key, f.label || key, inputType, val, f.required, step);
        }
    });
    return html;
}

// Delete
let deleteCallback = null;
function openDeleteConfirm(cb) {
    deleteCallback = cb;
    document.getElementById('deleteOverlay').classList.remove('hidden');
}
function cancelDelete() {
    deleteCallback = null;
    document.getElementById('deleteOverlay').classList.add('hidden');
}
async function confirmDelete() {
    if (deleteCallback) await deleteCallback();
    cancelDelete();
}

// ── INDEX PAGE ─────────────────────────────────────────
async function renderIndex() {
    setBreadcrumb([{ label: 'All Twins' }]);
    const page = document.querySelector('[data-page="index"]');
    page.innerHTML = '<div class="flex items-center justify-center py-20"><svg class="animate-spin h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"/></svg></div>';

    let schemas;
    try { schemas = await getSchemas(); } catch { page.innerHTML = '<p class="text-sm text-red-500 py-20 text-center">Cannot connect to API. Check the API URL below.</p>'; return; }

    const entities = schemas.filter(s => s.type === 'entity');
    const activities = schemas.filter(s => s.type === 'activity');

    page.innerHTML = `
    <div class="space-y-10">
        <div>
            <h1 class="text-2xl font-semibold tracking-tight text-gray-900">Twin Registry</h1>
            <p class="mt-1 text-sm text-gray-500">Schema-driven data platform. Select a twin to browse or manage records.</p>
        </div>
        <div class="grid grid-cols-3 gap-4">
            <div class="rounded-lg border border-gray-200 bg-white p-4">
                <div class="text-xs font-medium text-gray-500 uppercase tracking-wider">Entity Twins</div>
                <div class="mt-1 text-2xl font-semibold text-gray-900">${entities.length}</div>
            </div>
            <div class="rounded-lg border border-gray-200 bg-white p-4">
                <div class="text-xs font-medium text-gray-500 uppercase tracking-wider">Activity Twins</div>
                <div class="mt-1 text-2xl font-semibold text-gray-900">${activities.length}</div>
            </div>
            <div class="rounded-lg border border-gray-200 bg-white p-4">
                <div class="text-xs font-medium text-gray-500 uppercase tracking-wider">Total</div>
                <div class="mt-1 text-2xl font-semibold text-gray-900">${schemas.length}</div>
            </div>
        </div>
        ${renderTwinSection('Entity Twins', entities, 'blue')}
        ${renderTwinSection('Activity Twins', activities, 'emerald')}
    </div>`;
}

function renderTwinSection(title, items, color) {
    if (!items.length) return '';
    const cards = items.map(t => `
        <a href="#/twins/${t.name}" class="group block rounded-lg border border-gray-200 bg-white p-5 hover:border-gray-300 hover:shadow-sm transition-default">
            <div class="flex items-start justify-between">
                <div>
                    <div class="text-sm font-medium text-gray-900 group-hover:text-${color}-600">${t.label}</div>
                    <div class="mt-0.5 text-xs text-gray-400 font-mono">${t.name}</div>
                </div>
                ${typeBadge(t.type)}
            </div>
        </a>
    `).join('');
    return `<section>
        <div class="flex items-center gap-2 mb-4">
            <div class="h-5 w-1 rounded-full bg-${color}-500"></div>
            <h2 class="text-sm font-semibold text-gray-900 uppercase tracking-wider">${title}</h2>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">${cards}</div>
    </section>`;
}

// ── LIST PAGE ──────────────────────────────────────────
async function renderList(twinName) {
    currentTwin = twinName;
    const page = document.querySelector('[data-page="list"]');
    page.innerHTML = '<div class="flex items-center justify-center py-20"><svg class="animate-spin h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"/></svg></div>';

    const schema = await getSchema(twinName);
    if (!schema) { page.innerHTML = '<p class="text-sm text-red-500 py-10">Schema not found</p>'; return; }

    const isActivity = schema.type === 'activity';
    const fields = schema.fields || {};
    const related = schema.related_entities || [];

    setBreadcrumb([
        { label: 'All Twins', href: '/' },
        { label: schema.label },
    ]);

    // Load data
    const enrich = isActivity ? '?enrich=true' : '';
    const r = await api(`/twins/${twinName}${enrich}`);
    const items = (r.success ? r.data : []) || [];

    // Build header
    let thHtml = '<th class="px-4 py-3 text-left text-[11px] font-medium text-gray-500 uppercase tracking-wider">ID</th>';
    if (isActivity && related.length) {
        related.forEach(rel => { thHtml += `<th class="px-4 py-3 text-left text-[11px] font-medium text-gray-500 uppercase tracking-wider">${rel.label || rel.key}</th>`; });
    }
    visibleFields(fields).forEach(([key, f]) => {
        thHtml += `<th class="px-4 py-3 text-left text-[11px] font-medium text-gray-500 uppercase tracking-wider">${f.label || key}</th>`;
    });
    thHtml += '<th class="px-4 py-3 w-24"></th>';

    // Build rows
    let tbodyHtml = '';
    items.forEach(item => {
        let cells = `<td class="px-4 py-3 text-xs text-gray-400 font-mono">${item.id}</td>`;
        if (isActivity && related.length) {
            related.forEach(rel => {
                const enriched = item._enriched || {};
                cells += `<td class="px-4 py-3 text-xs text-gray-700">${enriched[rel.entity] || item[rel.key] || ''}</td>`;
            });
        }
        visibleFields(fields).forEach(([key, f]) => {
            cells += `<td class="px-4 py-3 text-xs text-gray-700">${fmtValue(item[key], f)}</td>`;
        });
        cells += `<td class="px-4 py-3 text-right">
            <div class="flex items-center justify-end gap-1">
                <a href="#/twins/${twinName}/${item.id}" class="rounded-md p-1 text-gray-400 hover:text-blue-600 hover:bg-blue-50 transition-default" title="View">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                </a>
                <button onclick="listEdit('${twinName}', ${item.id})" class="rounded-md p-1 text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-default" title="Edit">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                </button>
                <button onclick="listDelete('${twinName}', ${item.id})" class="rounded-md p-1 text-gray-400 hover:text-red-600 hover:bg-red-50 transition-default" title="Delete">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                </button>
            </div>
        </td>`;
        tbodyHtml += `<tr class="hover:bg-gray-50/50 transition-default">${cells}</tr>`;
    });

    const emptyHtml = items.length ? '' : `
        <div class="flex flex-col items-center justify-center py-16 text-center">
            <svg class="w-10 h-10 text-gray-300 mb-3" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"/></svg>
            <p class="text-sm text-gray-400">No records yet</p>
            <button onclick="listCreate('${twinName}')" class="mt-3 text-xs text-gray-900 font-medium hover:underline">Create the first one</button>
        </div>`;

    page.innerHTML = `
    <div class="space-y-6">
        <div class="flex items-center justify-between">
            <div>
                <h1 class="text-xl font-semibold tracking-tight text-gray-900">${schema.label}</h1>
                <div class="flex items-center gap-2 mt-0.5">
                    <span class="text-xs text-gray-400 font-mono">${twinName}</span>
                    ${typeBadge(schema.type)}
                    ${modeBadge(schema)}
                </div>
            </div>
            <div class="flex items-center gap-2">
                <button onclick="renderList('${twinName}')" class="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 transition-default">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
                    Refresh
                </button>
                <button onclick="listCreate('${twinName}')" class="inline-flex items-center gap-1.5 rounded-md bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800 transition-default">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
                    New Record
                </button>
            </div>
        </div>
        <div class="flex items-center gap-2">
            <span class="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600">${items.length} record${items.length !== 1 ? 's' : ''}</span>
        </div>
        <div class="rounded-lg border border-gray-200 bg-white overflow-hidden">
            ${items.length ? `<div class="overflow-x-auto">
                <table class="min-w-full divide-y divide-gray-200">
                    <thead><tr class="bg-gray-50/50">${thHtml}</tr></thead>
                    <tbody class="divide-y divide-gray-100">${tbodyHtml}</tbody>
                </table>
            </div>` : emptyHtml}
        </div>
    </div>`;
}

async function listCreate(twinName) {
    const schema = await getSchema(twinName);
    const fields = schema.fields || {};
    const related = schema.related_entities || [];
    const isActivity = schema.type === 'activity';
    const html = buildFormHtml(fields, isActivity ? related : [], null, false);
    openModal(`New ${schema.label}`, html, async () => {
        const body = collectFormData(fields, isActivity ? related : []);
        const r = await api(`/twins/${twinName}`, { method: 'POST', body: JSON.stringify(body) });
        if (!r.success) { alert(r.error || 'Failed'); return; }
        closeModal();
        renderList(twinName);
    });
}

async function listEdit(twinName, id) {
    const schema = await getSchema(twinName);
    const fields = schema.fields || {};
    const r = await api(`/twins/${twinName}/${id}`);
    const data = r.data || {};
    const html = buildFormHtml(fields, [], data.current || data, true);
    openModal(`Edit ${schema.label} #${id}`, html, async () => {
        const body = collectFormData(fields);
        const resp = await api(`/twins/${twinName}/${id}`, { method: 'PUT', body: JSON.stringify(body) });
        if (!resp.success) { alert(resp.error || 'Failed'); return; }
        closeModal();
        renderList(twinName);
    });
}

function listDelete(twinName, id) {
    openDeleteConfirm(async () => {
        await api(`/twins/${twinName}/${id}`, { method: 'DELETE' });
        renderList(twinName);
    });
}

// ── DETAIL PAGE ────────────────────────────────────────
async function renderDetail(twinName, twinId) {
    currentTwin = twinName;
    const page = document.querySelector('[data-page="detail"]');
    page.innerHTML = '<div class="flex items-center justify-center py-20"><svg class="animate-spin h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"/></svg></div>';

    const schema = await getSchema(twinName);
    if (!schema) { page.innerHTML = '<p class="text-sm text-red-500 py-10">Schema not found</p>'; return; }

    const isActivity = schema.type === 'activity';
    const fields = schema.fields || {};
    const related = schema.related_entities || [];
    const mode = getMode(schema);
    const enrich = isActivity ? '?enrich=true' : '';
    const r = await api(`/twins/${twinName}/${twinId}${enrich}`);
    if (!r.success) { page.innerHTML = '<p class="text-sm text-red-500 py-10">Record not found</p>'; return; }

    const data = r.data;
    const current = data.current || {};
    const history = data.history || [];

    setBreadcrumb([
        { label: 'All Twins', href: '/' },
        { label: schema.label, href: `/twins/${twinName}` },
        { label: `#${twinId}` },
    ]);

    // Title from first visible field
    const titleField = visibleFields(fields)[0];
    const title = titleField ? (current[titleField[0]] || `#${twinId}`) : `#${twinId}`;

    // Current state
    let currentHtml = '';
    visibleFields(fields).forEach(([key, f]) => {
        currentHtml += `<div class="flex items-center px-5 py-3">
            <div class="w-1/3 text-xs font-medium text-gray-500">${f.label || key}</div>
            <div class="w-2/3 text-sm text-gray-900">${fmtValue(current[key], f)}</div>
        </div>`;
    });

    // Relations
    let relHtml = '';
    if (isActivity && related.length) {
        related.forEach(rel => {
            relHtml += `<div class="flex items-center px-5 py-3">
                <div class="w-1/3 text-xs font-medium text-gray-500">${rel.label || rel.entity}</div>
                <div class="w-2/3 text-sm text-gray-900">
                    <a href="#/twins/${rel.entity}/${data[rel.key]}" class="text-blue-600 hover:underline font-mono text-xs">#${data[rel.key]}</a>
                </div>
            </div>`;
        });
    }

    // History
    const historyLabel = mode === 'versioned' ? 'Version History' : 'Time Series';
    let historyHtml = '';
    history.forEach((h, i) => {
        const isLatest = i === 0;
        const label = mode === 'versioned' ? `v${h.version}` : (h.time_key || '—');
        const hData = h.data || {};
        let changesHtml = '';
        visibleFields(fields).forEach(([key, f]) => {
            if (hData[key] !== undefined) {
                changesHtml += `<div class="flex items-center gap-2">
                    <span class="text-gray-400 w-24 shrink-0">${f.label || key}</span>
                    <span class="text-gray-900">${fmtValue(hData[key], f)}</span>
                </div>`;
            }
        });
        historyHtml += `<div class="px-5 py-4 ${isLatest ? 'bg-blue-50/30' : ''}">
            <div class="flex items-center gap-3 mb-2">
                <span class="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${isLatest ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'}">${label}</span>
                ${isLatest ? '<span class="text-[10px] font-medium text-blue-600 uppercase tracking-wider">Current</span>' : ''}
                <span class="text-[11px] text-gray-400 ml-auto font-mono">${h.ts || ''}</span>
            </div>
            <div class="space-y-1 text-xs">${changesHtml}</div>
        </div>`;
    });
    if (!historyHtml) historyHtml = '<div class="px-5 py-8 text-center text-xs text-gray-400">No history</div>';

    page.innerHTML = `
    <div class="space-y-8">
        <!-- Header -->
        <div class="flex items-center justify-between">
            <div>
                <div class="flex items-center gap-2">
                    <h1 class="text-xl font-semibold tracking-tight text-gray-900">${schema.label}: ${title}</h1>
                    ${typeBadge(schema.type)}
                </div>
                <div class="flex items-center gap-2 mt-1 text-xs text-gray-400">
                    <span class="font-mono">${twinName} / ${twinId}</span>
                    ${modeBadge(schema)}
                </div>
            </div>
            <div class="flex items-center gap-2">
                <button onclick="detailEdit('${twinName}', ${twinId})" class="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 transition-default">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                    Edit
                </button>
                <button onclick="detailDelete('${twinName}', ${twinId})" class="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 transition-default">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                    Delete
                </button>
            </div>
        </div>

        <!-- Current state -->
        <div class="rounded-lg border border-gray-200 bg-white overflow-hidden">
            <div class="px-5 py-3 border-b border-gray-100 bg-gray-50/50">
                <h2 class="text-xs font-semibold text-gray-600 uppercase tracking-wider">Current State</h2>
            </div>
            <div class="divide-y divide-gray-50">${currentHtml}</div>
        </div>

        ${relHtml ? `<!-- Relations -->
        <div class="rounded-lg border border-gray-200 bg-white overflow-hidden">
            <div class="px-5 py-3 border-b border-gray-100 bg-gray-50/50">
                <h2 class="text-xs font-semibold text-gray-600 uppercase tracking-wider">Relations</h2>
            </div>
            <div class="divide-y divide-gray-50">${relHtml}</div>
        </div>` : ''}

        <!-- History -->
        <div class="rounded-lg border border-gray-200 bg-white overflow-hidden">
            <div class="px-5 py-3 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between">
                <h2 class="text-xs font-semibold text-gray-600 uppercase tracking-wider">${historyLabel}</h2>
                <span class="text-xs text-gray-400">${history.length} entr${history.length !== 1 ? 'ies' : 'y'}</span>
            </div>
            <div class="divide-y divide-gray-100">${historyHtml}</div>
        </div>
    </div>`;
}

async function detailEdit(twinName, twinId) {
    const schema = await getSchema(twinName);
    const fields = schema.fields || {};
    const r = await api(`/twins/${twinName}/${twinId}`);
    const data = (r.data || {}).current || r.data || {};
    const html = buildFormHtml(fields, [], data, true);
    openModal(`Edit ${schema.label} #${twinId}`, html, async () => {
        const body = collectFormData(fields);
        const resp = await api(`/twins/${twinName}/${twinId}`, { method: 'PUT', body: JSON.stringify(body) });
        if (!resp.success) { alert(resp.error || 'Failed'); return; }
        closeModal();
        renderDetail(twinName, twinId);
    });
}

function detailDelete(twinName, twinId) {
    openDeleteConfirm(async () => {
        await api(`/twins/${twinName}/${twinId}`, { method: 'DELETE' });
        navigate(`/twins/${twinName}`);
    });
}
